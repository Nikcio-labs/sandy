//! Shared HTTP client for the public discovery APIs, with a bounded response
//! cache and size limit.

use std::collections::HashMap;
use std::io::Read;
use std::sync::{Arc, Mutex, OnceLock};
use std::time::{Duration, Instant};

use reqwest::blocking::Client;
use serde::de::DeserializeOwned;

const MAX_BODY: u64 = 12 * 1024 * 1024;
const CACHE_TTL: Duration = Duration::from_secs(300);
const CACHE_ENTRIES: usize = 1024;
/// A single repository can advertise hundreds of unique descriptor URLs, so the
/// entry cap alone would let one discovery pin gigabytes of raw text for the
/// whole TTL.
pub(super) const CACHE_BYTES: usize = 64 * 1024 * 1024;

type CacheMap = HashMap<String, (Instant, String)>;
type Cache = Arc<Mutex<CacheMap>>;
static SHARED_CACHE: OnceLock<Cache> = OnceLock::new();

#[derive(Clone)]
pub(crate) struct Http {
    client: Client,
    cache: Cache,
}

impl Http {
    /// A client with its own cache. Alternate endpoints and fixture servers
    /// must not share the public endpoints' cached responses.
    pub(crate) fn new() -> Result<Self, String> {
        Ok(Self {
            client: client()?,
            cache: new_cache(),
        })
    }

    /// A client sharing the process-wide cache for the public endpoints.
    pub(crate) fn shared() -> Result<Self, String> {
        Ok(Self {
            client: client()?,
            cache: SHARED_CACHE.get_or_init(new_cache).clone(),
        })
    }

    pub(crate) fn text(&self, url: &str) -> Result<String, String> {
        self.request(url)
    }

    pub(crate) fn json<T: DeserializeOwned>(&self, url: &str) -> Result<T, String> {
        serde_json::from_str(&self.text(url)?).map_err(|e| format!("Invalid JSON from {url}: {e}"))
    }

    fn request(&self, url: &str) -> Result<String, String> {
        // Cache successes only; a rate limit or missing repository must remain visible.
        if let Some((at, body)) = self.cache.lock().map_err(|e| e.to_string())?.get(url)
            && at.elapsed() < CACHE_TTL
        {
            return Ok(body.clone());
        }
        let result = self.request_uncached(url);
        match &result {
            Ok(_) => log::info!(target: "http", "GET {url}"),
            Err(error) => log::error!(target: "http", "GET {url}\n{error}"),
        }
        let body = result?;
        let mut entries = self.cache.lock().map_err(|e| e.to_string())?;
        entries.insert(url.into(), (Instant::now(), body.clone()));
        enforce_limits(&mut entries);
        Ok(body)
    }

    /// Retained body bytes, so tests can assert the cache budget instead of
    /// measuring process memory.
    #[cfg(test)]
    pub(crate) fn retained_bytes(&self) -> usize {
        self.cache
            .lock()
            .map(|entries| entries.values().map(|(_, body)| body.len()).sum())
            .unwrap_or(0)
    }

    fn request_uncached(&self, url: &str) -> Result<String, String> {
        let response = self
            .client
            .get(url)
            .send()
            .map_err(|e| format!("{url}: {e}"))?;
        let status = response.status();
        if !status.is_success() {
            let explanation = if status.as_u16() == 403 || status.as_u16() == 429 {
                " (public API rate limit or access policy; retry later)"
            } else {
                ""
            };
            return Err(format!("{url}: HTTP {status}{explanation}"));
        }
        let mut body = String::new();
        response
            .take(MAX_BODY + 1)
            .read_to_string(&mut body)
            .map_err(|e| e.to_string())?;
        if body.len() as u64 > MAX_BODY {
            return Err(format!("Metadata from {url} exceeds 12 MiB"));
        }
        Ok(body)
    }
}

/// Expired entries are dead weight, so drop them first; then evict the oldest
/// responses until both the entry and byte caps hold. The newest response is
/// kept unless it alone exceeds the byte budget.
fn enforce_limits(entries: &mut CacheMap) {
    entries.retain(|_, (at, _)| at.elapsed() < CACHE_TTL);
    let mut bytes: usize = entries.values().map(|(_, body)| body.len()).sum();
    while entries.len() > CACHE_ENTRIES || bytes > CACHE_BYTES {
        let Some(oldest) = entries
            .iter()
            .min_by_key(|(_, (at, _))| *at)
            .map(|(url, _)| url.clone())
        else {
            break;
        };
        if let Some((_, body)) = entries.remove(&oldest) {
            bytes -= body.len();
        }
    }
}

fn client() -> Result<Client, String> {
    Client::builder()
        .user_agent("Sandy/0.1 (public sandbox-kit discovery)")
        .connect_timeout(Duration::from_secs(10))
        .timeout(Duration::from_secs(30))
        .build()
        .map_err(|e| e.to_string())
}

fn new_cache() -> Cache {
    Arc::new(Mutex::new(HashMap::new()))
}
