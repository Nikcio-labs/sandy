//! GitHub REST client for the endpoints discovery needs.

use reqwest::Url;
use serde_json::Value;

use super::Result;
use super::http::Http;
use super::types::{Commit, Repository, Tag, Tree};

const GITHUB_API: &str = "https://api.github.com";
const RAW_CONTENT: &str = "https://raw.githubusercontent.com";

#[derive(Clone)]
pub struct Github {
    http: Http,
    api: String,
    raw: String,
}

impl Github {
    /// The public, unauthenticated GitHub endpoints, sharing the process-wide
    /// response cache across commands.
    pub fn public() -> Result<Self> {
        Ok(Self {
            http: Http::shared()?,
            api: GITHUB_API.into(),
            raw: RAW_CONTENT.into(),
        })
    }

    /// A client against alternate base URLs, such as GitHub Enterprise or a
    /// fixture server, with its own response cache.
    pub fn new(api: impl Into<String>, raw: impl Into<String>) -> Result<Self> {
        Ok(Self {
            http: Http::new()?,
            api: api.into(),
            raw: raw.into(),
        })
    }

    /// Every tag, newest first, following GitHub's 100-per-page pagination.
    /// GitHub has no cursor beyond the page number, so the 10,000-tag ceiling
    /// is where discovery asks for an explicit reference instead.
    pub fn tags(&self, repository: &str) -> Result<Vec<Tag>> {
        let mut tags = Vec::new();
        for page in 1..=100 {
            let url = format!(
                "{}/repos/{repository}/tags?per_page=100&page={page}",
                self.api
            );
            let value: Value = self.http.json(&url)?;
            if !value.is_array() {
                return Err("GitHub tags response is not an array".into());
            }
            let entries: Vec<Tag> = serde_json::from_value(value)
                .map_err(|e| format!("Invalid JSON from {url}: {e}"))?;
            let count = entries.len();
            tags.extend(entries);
            if count < 100 {
                return Ok(tags);
            }
        }
        Err("GitHub repository has over 10,000 tags; choose a reference directly".into())
    }

    pub fn repository(&self, repository: &str) -> Result<Repository> {
        self.http.json(&format!("{}/repos/{repository}", self.api))
    }

    pub fn commit(&self, repository: &str, reference: &str) -> Result<Commit> {
        self.http.json(&format!(
            "{}/repos/{repository}/commits/{}",
            self.api,
            encode_path(reference)
        ))
    }

    pub fn tree(&self, repository: &str, commit: &str) -> Result<Tree> {
        self.http.json(&format!(
            "{}/repos/{repository}/git/trees/{commit}?recursive=1",
            self.api
        ))
    }

    /// A raw descriptor. Each path segment is encoded separately so the
    /// repository layout's slashes survive while spaces and reserved
    /// characters do not split the URL.
    pub fn file(&self, repository: &str, commit: &str, path: &str) -> Result<String> {
        let path = path
            .split('/')
            .map(encode_path)
            .collect::<Vec<_>>()
            .join("/");
        self.http
            .text(&format!("{}/{repository}/{commit}/{path}", self.raw))
    }
}

/// The `git+https` source sbx accepts for a kit directory in a GitHub
/// repository.
pub fn git_source(repository: &str, commit: &str, directory: &str) -> String {
    format!(
        "git+https://github.com/{repository}.git#ref={}&dir={}",
        encoded(commit),
        encoded(directory)
    )
}

pub fn source_repository(source: &str) -> Option<&str> {
    let url = source.strip_prefix("git+https://github.com/")?;
    Some(url.split('#').next()?.trim_end_matches(".git"))
}

fn encoded(value: &str) -> String {
    // Form encoding is also the documented encoding of the Git fragment's ref/dir pairs.
    // The URL is a compile-time constant, so parse/query can't actually fail;
    // fall back to the raw value (safe, just unencoded) if it somehow did.
    Url::parse_with_params("https://sandy.invalid", &[("v", value)])
        .map(|url| {
            url.query()
                .unwrap_or_default()
                .trim_start_matches("v=")
                .to_string()
        })
        .unwrap_or_else(|_| value.to_string())
}

fn encode_path(value: &str) -> String {
    encoded(value).replace('+', "%20")
}
