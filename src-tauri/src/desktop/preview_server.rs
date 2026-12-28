use crate::sbx;
use sandy_external::sbx::{commands, ssh};
use serde::Serialize;
use std::collections::HashMap;
use std::io::{Read, Write};
use std::net::{TcpListener, TcpStream};
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::{Arc, Mutex, OnceLock};
use std::time::{Duration, Instant};
use uuid::Uuid;

const MAX_ENTRIES: usize = 16;
const MAX_CONCURRENT_CONNECTIONS: usize = 16;
const MAX_REQUEST_BYTES: usize = 8 * 1024;
const MAX_ASSET_BYTES: usize = 8 * 1024 * 1024;
const MAX_HTML_CHARS: usize = 500_000;
const IO_TIMEOUT: Duration = Duration::from_secs(5);

#[derive(Serialize)]
pub struct HtmlPreviewHandle {
    pub id: String,
    pub url: String,
}

struct PreviewEntry {
    seq: u64,
    host: String,
    root_dir: String,
    html_rel_path: String,
    html: String,
}

#[derive(Default)]
struct PreviewState {
    next_seq: u64,
    entries: HashMap<String, PreviewEntry>,
}

struct PreviewStore {
    port: OnceLock<u16>,
    start_lock: Mutex<()>,
    state: Mutex<PreviewState>,
    active_connections: AtomicUsize,
    io_timeout: Duration,
}

impl Default for PreviewStore {
    fn default() -> Self {
        Self {
            port: OnceLock::new(),
            start_lock: Mutex::new(()),
            state: Mutex::new(PreviewState::default()),
            active_connections: AtomicUsize::new(0),
            io_timeout: IO_TIMEOUT,
        }
    }
}

#[derive(Default)]
pub struct HtmlPreviews {
    inner: Arc<PreviewStore>,
}

struct ConnectionGuard<'a>(&'a AtomicUsize);

impl Drop for ConnectionGuard<'_> {
    fn drop(&mut self) {
        self.0.fetch_sub(1, Ordering::AcqRel);
    }
}

fn validate_file_path(path: &str) -> Result<(), String> {
    if !path.starts_with('/') || path.contains('\0') || path == "/" || path.ends_with('/') {
        return Err("Choose a valid HTML file path inside the sandbox.".into());
    }
    if path[1..]
        .split('/')
        .any(|segment| segment.is_empty() || matches!(segment, "." | ".."))
    {
        return Err("Enter a valid sandbox path.".into());
    }
    Ok(())
}

fn parent_dir(path: &str) -> &str {
    match path.rfind('/') {
        Some(0) | None => "/",
        Some(idx) => &path[..idx],
    }
}

// Mirrors the frontend's String.length limit in UTF-16 code units without splitting a surrogate pair.
fn bound_html(mut html: String) -> String {
    let mut units = 0usize;
    for (index, ch) in html.char_indices() {
        let next = units + ch.len_utf16();
        if next > MAX_HTML_CHARS {
            html.truncate(index);
            return html;
        }
        units = next;
    }
    html
}

fn resolve_root_and_rel(file_path: &str, workspace: Option<&str>) -> (String, String) {
    if let Some(ws) = workspace
        .map(str::trim)
        .filter(|ws| ws.starts_with('/') && !ws.chars().any(char::is_control))
    {
        let trimmed = ws.trim_end_matches('/');
        let root = if trimmed.is_empty() { "/" } else { trimmed };
        if root == "/" {
            return ("/".into(), file_path[1..].to_owned());
        }
        let prefix = format!("{root}/");
        if let Some(rel) = file_path.strip_prefix(&prefix) {
            return (root.to_owned(), rel.to_owned());
        }
    }
    let parent = parent_dir(file_path);
    let rel = if parent == "/" {
        &file_path[1..]
    } else {
        file_path
            .strip_prefix(&format!("{parent}/"))
            .unwrap_or(file_path)
    };
    (parent.to_owned(), rel.to_owned())
}

fn percent_encode_segment(segment: &str) -> String {
    let mut out = String::with_capacity(segment.len());
    for byte in segment.bytes() {
        if byte.is_ascii_alphanumeric() || matches!(byte, b'-' | b'_' | b'.' | b'~') {
            out.push(byte as char);
        } else {
            out.push('%');
            let hex = b"0123456789ABCDEF";
            out.push(hex[(byte >> 4) as usize] as char);
            out.push(hex[(byte & 0x0f) as usize] as char);
        }
    }
    out
}

fn percent_encode_path(rel_path: &str) -> String {
    rel_path
        .split('/')
        .map(percent_encode_segment)
        .collect::<Vec<_>>()
        .join("/")
}

fn hex_value(byte: u8) -> Option<u8> {
    match byte {
        b'0'..=b'9' => Some(byte - b'0'),
        b'a'..=b'f' => Some(byte - b'a' + 10),
        b'A'..=b'F' => Some(byte - b'A' + 10),
        _ => None,
    }
}

fn percent_decode(raw: &str) -> Option<String> {
    let bytes = raw.as_bytes();
    let mut out = Vec::with_capacity(bytes.len());
    let mut idx = 0;
    while idx < bytes.len() {
        if bytes[idx] == b'%' {
            if idx + 2 >= bytes.len() {
                return None;
            }
            let hi = hex_value(bytes[idx + 1])?;
            let lo = hex_value(bytes[idx + 2])?;
            out.push((hi << 4) | lo);
            idx += 3;
        } else {
            out.push(bytes[idx]);
            idx += 1;
        }
    }
    let decoded = String::from_utf8(out).ok()?;
    if decoded.contains('\0') {
        return None;
    }
    Some(decoded)
}

fn normalize_rel_path(decoded: &str) -> Option<String> {
    if decoded.is_empty() || decoded.starts_with('/') {
        return None;
    }
    let mut parts = Vec::new();
    for part in decoded.split('/') {
        if part.is_empty() || part == "." || part == ".." {
            return None;
        }
        parts.push(part);
    }
    if parts.is_empty() {
        return None;
    }
    Some(parts.join("/"))
}

fn has_dot_segment(rel_path: &str) -> bool {
    rel_path.split('/').any(|segment| segment.starts_with('.'))
}

fn asset_mime_type(rel_path: &str) -> Option<&'static str> {
    let (_, ext) = rel_path.rsplit_once('.')?;
    match ext.to_ascii_lowercase().as_str() {
        "html" | "htm" => Some("text/html; charset=utf-8"),
        "css" => Some("text/css; charset=utf-8"),
        "js" | "mjs" => Some("text/javascript; charset=utf-8"),
        "json" => Some("application/json; charset=utf-8"),
        "svg" => Some("image/svg+xml"),
        "png" => Some("image/png"),
        "jpg" | "jpeg" => Some("image/jpeg"),
        "gif" => Some("image/gif"),
        "webp" => Some("image/webp"),
        "avif" => Some("image/avif"),
        "bmp" => Some("image/bmp"),
        "ico" => Some("image/x-icon"),
        "woff" => Some("font/woff"),
        "woff2" => Some("font/woff2"),
        "ttf" => Some("font/ttf"),
        "otf" => Some("font/otf"),
        "txt" => Some("text/plain; charset=utf-8"),
        "xml" => Some("application/xml; charset=utf-8"),
        "wasm" => Some("application/wasm"),
        "map" => Some("application/json; charset=utf-8"),
        _ => None,
    }
}

fn host_matches(header_value: &str, port: u16) -> bool {
    let expected = format!("127.0.0.1:{port}");
    header_value.trim().eq_ignore_ascii_case(&expected)
}

fn preview_csp(port: u16) -> String {
    let origin = format!("http://127.0.0.1:{port}");
    format!(
        "default-src https: data: blob: {origin}; \
         script-src 'unsafe-inline' 'unsafe-eval' https: data: blob: {origin}; \
         style-src 'unsafe-inline' https: data: blob: {origin}; \
         img-src https: data: blob: {origin}; \
         font-src https: data: blob: {origin}; \
         media-src https: data: blob: {origin}; \
         connect-src https:; \
         frame-src https:; \
         object-src 'none'; \
         base-uri 'none'; \
         form-action 'none'"
    )
}

const PERMISSIONS_POLICY: &str = "camera=(), microphone=(), geolocation=(), usb=(), serial=(), hid=(), bluetooth=(), clipboard-read=(), clipboard-write=(), display-capture=(), payment=(), fullscreen=()";
const REFERRER_POLICY: &str = "no-referrer";
const CORS_ANY_ORIGIN: &str = "*";

fn write_response(
    stream: &mut TcpStream,
    port: u16,
    status: &str,
    content_type: &str,
    body: &[u8],
    extra_headers: &[(&str, &str)],
    head_only: bool,
) {
    let csp = preview_csp(port);
    let mut header = format!(
        "HTTP/1.1 {status}\r\n\
         Content-Type: {content_type}\r\n\
         Content-Length: {}\r\n\
         X-Content-Type-Options: nosniff\r\n\
         Content-Security-Policy: {csp}\r\n\
         Permissions-Policy: {PERMISSIONS_POLICY}\r\n\
         Referrer-Policy: {REFERRER_POLICY}\r\n\
         Cache-Control: no-store\r\n\
         Connection: close\r\n",
        body.len()
    );
    for (name, value) in extra_headers {
        header.push_str(name);
        header.push_str(": ");
        header.push_str(value);
        header.push_str("\r\n");
    }
    header.push_str("\r\n");
    let _ = stream.write_all(header.as_bytes());
    if !head_only && !body.is_empty() {
        let _ = stream.write_all(body);
    }
    let _ = stream.flush();
}

fn write_asset_response(
    stream: &mut TcpStream,
    port: u16,
    status: &str,
    content_type: &str,
    body: &[u8],
    head_only: bool,
) {
    write_response(
        stream,
        port,
        status,
        content_type,
        body,
        &[("Access-Control-Allow-Origin", CORS_ANY_ORIGIN)],
        head_only,
    );
}

fn read_http_request(stream: &mut TcpStream, timeout: Duration) -> Option<String> {
    let deadline = Instant::now() + timeout;
    let mut buf = Vec::with_capacity(1024);
    let mut chunk = [0u8; 1024];
    loop {
        let remaining = deadline.checked_duration_since(Instant::now())?;
        if remaining.is_zero() {
            return None;
        }
        stream.set_read_timeout(Some(remaining)).ok()?;
        let read = stream.read(&mut chunk).ok()?;
        if read == 0 {
            return None;
        }
        buf.extend_from_slice(&chunk[..read]);
        if buf.windows(4).any(|w| w == b"\r\n\r\n") {
            break;
        }
        if buf.len() >= MAX_REQUEST_BYTES {
            return None;
        }
    }
    String::from_utf8(buf).ok()
}

fn handle_connection(store: &PreviewStore, mut stream: TcpStream, port: u16) {
    let timeout = store.io_timeout;
    let _ = stream.set_read_timeout(Some(timeout));
    let _ = stream.set_write_timeout(Some(timeout));

    let Some(raw) = read_http_request(&mut stream, timeout) else {
        write_response(
            &mut stream,
            port,
            "400 Bad Request",
            "text/plain; charset=utf-8",
            b"Bad Request",
            &[],
            false,
        );
        return;
    };

    let mut lines = raw.split("\r\n");
    let Some(request_line) = lines.next() else {
        write_response(
            &mut stream,
            port,
            "400 Bad Request",
            "text/plain; charset=utf-8",
            b"Bad Request",
            &[],
            false,
        );
        return;
    };
    let mut parts = request_line.split_whitespace();
    let (Some(method), Some(target), Some(_version)) = (parts.next(), parts.next(), parts.next())
    else {
        write_response(
            &mut stream,
            port,
            "400 Bad Request",
            "text/plain; charset=utf-8",
            b"Bad Request",
            &[],
            false,
        );
        return;
    };

    let head_only = match method {
        "GET" => false,
        "HEAD" => true,
        _ => {
            write_response(
                &mut stream,
                port,
                "405 Method Not Allowed",
                "text/plain; charset=utf-8",
                b"Method Not Allowed",
                &[],
                false,
            );
            return;
        }
    };

    let host_header = lines.take_while(|line| !line.is_empty()).find_map(|line| {
        let (name, value) = line.split_once(':')?;
        name.trim().eq_ignore_ascii_case("host").then_some(value)
    });
    let Some(host_header) = host_header else {
        write_response(
            &mut stream,
            port,
            "403 Forbidden",
            "text/plain; charset=utf-8",
            b"Forbidden",
            &[],
            head_only,
        );
        return;
    };
    if !host_matches(host_header, port) {
        write_response(
            &mut stream,
            port,
            "403 Forbidden",
            "text/plain; charset=utf-8",
            b"Forbidden",
            &[],
            head_only,
        );
        return;
    }

    let path_only = target.split(['?', '#']).next().unwrap_or(target);
    let Some(stripped) = path_only.strip_prefix('/') else {
        write_response(
            &mut stream,
            port,
            "400 Bad Request",
            "text/plain; charset=utf-8",
            b"Bad Request",
            &[],
            head_only,
        );
        return;
    };
    let Some((token, raw_rel)) = stripped.split_once('/') else {
        write_response(
            &mut stream,
            port,
            "404 Not Found",
            "text/plain; charset=utf-8",
            b"Not Found",
            &[],
            head_only,
        );
        return;
    };
    if Uuid::parse_str(token).is_err() {
        write_response(
            &mut stream,
            port,
            "404 Not Found",
            "text/plain; charset=utf-8",
            b"Not Found",
            &[],
            head_only,
        );
        return;
    }
    let Some(decoded_rel) = percent_decode(raw_rel) else {
        write_response(
            &mut stream,
            port,
            "400 Bad Request",
            "text/plain; charset=utf-8",
            b"Bad Request",
            &[],
            head_only,
        );
        return;
    };
    let Some(rel_path) = normalize_rel_path(&decoded_rel) else {
        write_response(
            &mut stream,
            port,
            "403 Forbidden",
            "text/plain; charset=utf-8",
            b"Forbidden",
            &[],
            head_only,
        );
        return;
    };

    let (host, root_dir, main_html) = {
        let Ok(state) = store.state.lock() else {
            write_response(
                &mut stream,
                port,
                "500 Internal Server Error",
                "text/plain; charset=utf-8",
                b"Internal Server Error",
                &[],
                head_only,
            );
            return;
        };
        let Some(entry) = state.entries.get(token) else {
            write_response(
                &mut stream,
                port,
                "404 Not Found",
                "text/plain; charset=utf-8",
                b"Not Found",
                &[],
                head_only,
            );
            return;
        };
        if rel_path == entry.html_rel_path {
            (
                entry.host.clone(),
                entry.root_dir.clone(),
                Some(entry.html.clone()),
            )
        } else {
            (entry.host.clone(), entry.root_dir.clone(), None)
        }
    };

    if let Some(html) = main_html {
        write_response(
            &mut stream,
            port,
            "200 OK",
            "text/html; charset=utf-8",
            html.as_bytes(),
            &[],
            head_only,
        );
        return;
    }

    if has_dot_segment(&rel_path) {
        write_asset_response(
            &mut stream,
            port,
            "403 Forbidden",
            "text/plain; charset=utf-8",
            b"Forbidden",
            head_only,
        );
        return;
    }
    let Some(mime) = asset_mime_type(&rel_path) else {
        write_asset_response(
            &mut stream,
            port,
            "403 Forbidden",
            "text/plain; charset=utf-8",
            b"Forbidden",
            head_only,
        );
        return;
    };
    match ssh::preview_in_root(&host, &root_dir, &rel_path, MAX_ASSET_BYTES + 1) {
        Ok(bytes) if bytes.len() > MAX_ASSET_BYTES => {
            write_asset_response(
                &mut stream,
                port,
                "413 Payload Too Large",
                "text/plain; charset=utf-8",
                b"Asset too large",
                head_only,
            );
        }
        Ok(bytes) => {
            write_asset_response(&mut stream, port, "200 OK", mime, &bytes, head_only);
        }
        Err(_) => {
            write_asset_response(
                &mut stream,
                port,
                "404 Not Found",
                "text/plain; charset=utf-8",
                b"Not Found",
                head_only,
            );
        }
    }
}

impl PreviewStore {
    fn ensure_started(self: &Arc<Self>) -> Result<u16, String> {
        if let Some(port) = self.port.get() {
            return Ok(*port);
        }
        let _guard = self
            .start_lock
            .lock()
            .map_err(|_| "HTML preview server unavailable.")?;
        if let Some(port) = self.port.get() {
            return Ok(*port);
        }
        let listener = TcpListener::bind(("127.0.0.1", 0))
            .map_err(|_| "Couldn't start isolated HTML preview server.")?;
        let port = listener
            .local_addr()
            .map_err(|_| "Couldn't read HTML preview server address.")?
            .port();
        let store = Arc::clone(self);
        std::thread::Builder::new()
            .name("sandy-html-preview".into())
            .spawn(move || {
                for incoming in listener.incoming() {
                    let Ok(stream) = incoming else {
                        continue;
                    };
                    if store.active_connections.fetch_add(1, Ordering::AcqRel)
                        >= MAX_CONCURRENT_CONNECTIONS
                    {
                        store.active_connections.fetch_sub(1, Ordering::AcqRel);
                        continue;
                    }
                    let worker_store = Arc::clone(&store);
                    let spawned = std::thread::Builder::new()
                        .name("sandy-html-preview-req".into())
                        .spawn(move || {
                            let _guard = ConnectionGuard(&worker_store.active_connections);
                            handle_connection(&worker_store, stream, port);
                        });
                    if spawned.is_err() {
                        store.active_connections.fetch_sub(1, Ordering::AcqRel);
                    }
                }
            })
            .map_err(|_| "Couldn't spawn HTML preview server thread.")?;
        let _ = self.port.set(port);
        Ok(port)
    }
}

impl HtmlPreviews {
    pub fn register(
        &self,
        sandbox: &str,
        file_path: &str,
        html: String,
        existing_id: Option<&str>,
    ) -> Result<HtmlPreviewHandle, String> {
        validate_file_path(file_path)?;
        let html = bound_html(html);
        super::running(sandbox)?;
        let ssh_host = sbx::connection_info(sandbox)?.host;
        let workspace =
            sbx::run_capture_read(&commands::workspace_directory(sandbox).arg_refs()).ok();
        let (root_dir, html_rel_path) = resolve_root_and_rel(file_path, workspace.as_deref());
        let port = self.inner.ensure_started()?;

        let token = {
            let mut state = self
                .inner
                .state
                .lock()
                .map_err(|_| "HTML preview store unavailable.")?;
            let reused = existing_id
                .filter(|id| Uuid::parse_str(id).is_ok() && state.entries.contains_key(*id))
                .map(str::to_owned);
            let id = reused.unwrap_or_else(|| Uuid::new_v4().to_string());
            state.next_seq = state.next_seq.saturating_add(1);
            let seq = state.next_seq;
            state.entries.insert(
                id.clone(),
                PreviewEntry {
                    seq,
                    host: ssh_host,
                    root_dir,
                    html_rel_path: html_rel_path.clone(),
                    html,
                },
            );
            while state.entries.len() > MAX_ENTRIES {
                let Some(oldest_key) = state
                    .entries
                    .iter()
                    .min_by_key(|(_, entry)| entry.seq)
                    .map(|(key, _)| key.clone())
                else {
                    break;
                };
                state.entries.remove(&oldest_key);
            }
            id
        };

        let encoded_rel = percent_encode_path(&html_rel_path);
        Ok(HtmlPreviewHandle {
            url: format!("http://127.0.0.1:{port}/{token}/{encoded_rel}"),
            id: token,
        })
    }

    pub fn remove(&self, id: &str) {
        if let Ok(mut state) = self.inner.state.lock() {
            state.entries.remove(id);
        }
    }

    pub fn clear(&self) {
        if let Ok(mut state) = self.inner.state.lock() {
            state.entries.clear();
        }
    }
}

#[cfg(test)]
#[allow(clippy::unwrap_used, clippy::expect_used)]
mod tests {
    use super::*;

    #[test]
    fn validates_host_header_strictly() {
        assert!(host_matches("127.0.0.1:43210", 43210));
        assert!(host_matches(" 127.0.0.1:43210 ", 43210));
        assert!(!host_matches("localhost:43210", 43210));
        assert!(!host_matches("127.0.0.1:12345", 43210));
        assert!(!host_matches("evil.example:43210", 43210));
    }

    #[test]
    fn rejects_traversal_and_dotfiles_and_allows_web_assets() {
        assert_eq!(
            normalize_rel_path("assets/logo.png"),
            Some("assets/logo.png".into())
        );
        assert_eq!(normalize_rel_path("../secret"), None);
        assert_eq!(normalize_rel_path("assets/../secret"), None);
        assert_eq!(normalize_rel_path("/abs.png"), None);
        assert!(has_dot_segment(".env"));
        assert!(has_dot_segment("assets/.git/config"));
        assert!(!has_dot_segment("assets/logo.png"));
        assert_eq!(
            asset_mime_type("app.js"),
            Some("text/javascript; charset=utf-8")
        );
        assert_eq!(asset_mime_type("logo.PNG"), Some("image/png"));
        assert_eq!(asset_mime_type("logo.svg"), Some("image/svg+xml"));
        assert_eq!(asset_mime_type("id_rsa"), None);
        assert_eq!(asset_mime_type("script.sh"), None);
    }

    #[test]
    fn csp_allows_https_and_preview_port_while_blocking_host_connect() {
        let csp = preview_csp(45678);
        assert!(csp.contains(
            "script-src 'unsafe-inline' 'unsafe-eval' https: data: blob: http://127.0.0.1:45678"
        ));
        assert!(csp.contains("connect-src https:;"));
        assert!(!csp.contains("connect-src https: http:"));
        assert!(csp.contains("object-src 'none'"));
        assert!(csp.contains("base-uri 'none'"));
        assert!(csp.contains("form-action 'none'"));
    }

    #[test]
    fn serves_registered_html_over_loopback_without_cors() {
        let store = Arc::new(PreviewStore::default());
        let port = store.ensure_started().unwrap();
        let token = Uuid::new_v4().to_string();
        {
            let mut state = store.state.lock().unwrap();
            state.entries.insert(
                token.clone(),
                PreviewEntry {
                    seq: 1,
                    host: "unused.sbx".into(),
                    root_dir: "/workspace".into(),
                    html_rel_path: "index.html".into(),
                    html: "<h1>Hello Preview</h1>".into(),
                },
            );
        }

        let mut stream = TcpStream::connect(("127.0.0.1", port)).unwrap();
        let req = format!(
            "GET /{token}/index.html HTTP/1.1\r\nHost: 127.0.0.1:{port}\r\nConnection: close\r\n\r\n"
        );
        stream.write_all(req.as_bytes()).unwrap();
        let mut resp = String::new();
        stream.read_to_string(&mut resp).unwrap();

        assert!(resp.starts_with("HTTP/1.1 200 OK\r\n"));
        assert!(resp.contains("Content-Type: text/html; charset=utf-8"));
        assert!(resp.contains("Content-Security-Policy:"));
        assert!(resp.contains("Permissions-Policy:"));
        assert!(resp.contains("Referrer-Policy: no-referrer"));
        assert!(
            !resp
                .to_ascii_lowercase()
                .contains("access-control-allow-origin")
        );
        assert!(resp.ends_with("<h1>Hello Preview</h1>"));

        let mut bad_host = TcpStream::connect(("127.0.0.1", port)).unwrap();
        let bad_req = format!(
            "GET /{token}/index.html HTTP/1.1\r\nHost: evil.example:{port}\r\nConnection: close\r\n\r\n"
        );
        bad_host.write_all(bad_req.as_bytes()).unwrap();
        let mut bad_resp = String::new();
        bad_host.read_to_string(&mut bad_resp).unwrap();
        assert!(bad_resp.starts_with("HTTP/1.1 403 Forbidden\r\n"));
    }

    #[test]
    fn encodes_and_decodes_backslash_filenames() {
        let name = "assets/back\\slash.txt";
        let encoded = percent_encode_path(name);
        assert_eq!(encoded, "assets/back%5Cslash.txt");
        let decoded = percent_decode(&encoded).unwrap();
        assert_eq!(decoded, name);
        assert_eq!(normalize_rel_path(&decoded), Some(name.to_owned()));
    }

    #[test]
    fn asset_responses_carry_preview_security_headers_and_token_cors() {
        for content_type in [
            "text/javascript; charset=utf-8",
            "text/html; charset=utf-8",
            "image/svg+xml",
            "application/xml; charset=utf-8",
            "font/woff2",
        ] {
            let listener = TcpListener::bind(("127.0.0.1", 0)).unwrap();
            let port = listener.local_addr().unwrap().port();
            let mut client = TcpStream::connect(("127.0.0.1", port)).unwrap();
            let (mut server, _) = listener.accept().unwrap();
            write_asset_response(
                &mut server,
                port,
                "200 OK",
                content_type,
                b"asset-body",
                false,
            );
            drop(server);
            let mut resp = String::new();
            client.read_to_string(&mut resp).unwrap();
            assert!(resp.starts_with("HTTP/1.1 200 OK\r\n"));
            assert!(resp.contains(&format!("Content-Type: {content_type}")));
            assert!(resp.contains(&format!("Content-Security-Policy: {}", preview_csp(port))));
            assert!(resp.contains("Permissions-Policy:"));
            assert!(resp.contains("Referrer-Policy: no-referrer"));
            assert!(resp.contains("Access-Control-Allow-Origin: *"));
            assert!(resp.ends_with("\r\n\r\nasset-body"));
        }
    }

    #[test]
    fn bounds_stored_html_to_the_documented_utf16_preview_limit() {
        let exact = "a".repeat(MAX_HTML_CHARS);
        assert_eq!(bound_html(exact.clone()), exact);

        let oversized_ascii = format!("{exact}z");
        assert_eq!(bound_html(oversized_ascii), exact);

        let bmp = "中".repeat(MAX_HTML_CHARS);
        let bmp_over = format!("{bmp}中");
        let bounded_bmp = bound_html(bmp_over);
        assert_eq!(bounded_bmp, bmp);
        assert_eq!(bounded_bmp.encode_utf16().count(), MAX_HTML_CHARS);

        // Each emoji is two UTF-16 code units, so the limit holds MAX_HTML_CHARS / 2 of them and must not split the boundary emoji.
        let emoji_budget = MAX_HTML_CHARS / 2;
        let emoji = "😀".repeat(emoji_budget);
        let emoji_over = format!("{emoji}z");
        let bounded_emoji = bound_html(emoji_over);
        assert_eq!(bounded_emoji, emoji);
        assert_eq!(bounded_emoji.encode_utf16().count(), MAX_HTML_CHARS);
        assert!(!bounded_emoji.contains('z'));
        // Replacing the last emoji with a trailing non-BMP character would exceed the limit and must be dropped whole.
        let odd_prefix = format!("{}{}", "a".repeat(MAX_HTML_CHARS - 1), "😀");
        assert_eq!(bound_html(odd_prefix), "a".repeat(MAX_HTML_CHARS - 1));
    }

    #[test]
    fn trickled_incomplete_requests_release_workers_after_total_deadline() {
        let store = Arc::new(PreviewStore {
            io_timeout: Duration::from_millis(150),
            ..PreviewStore::default()
        });
        let port = store.ensure_started().unwrap();
        let mut client = TcpStream::connect(("127.0.0.1", port)).unwrap();
        client
            .write_all(b"GET / HTTP/1.1\r\nHost: 127.0.0.1")
            .unwrap();
        let wait_for = |target: usize| {
            let started = Instant::now();
            while started.elapsed() < Duration::from_secs(2) {
                if store.active_connections.load(Ordering::Acquire) == target {
                    return true;
                }
                std::thread::sleep(Duration::from_millis(5));
            }
            false
        };
        assert!(wait_for(1), "connection should be accepted by a worker");
        let started = Instant::now();
        let trickle = std::thread::spawn(move || {
            for _ in 0..100 {
                if client.write_all(b"X").is_err() {
                    break;
                }
                std::thread::sleep(Duration::from_millis(20));
            }
        });
        let mut released = false;
        while started.elapsed() < Duration::from_millis(750) {
            if store.active_connections.load(Ordering::Acquire) == 0 {
                released = true;
                break;
            }
            std::thread::sleep(Duration::from_millis(10));
        }
        assert!(
            released,
            "trickled request should release its worker after the total deadline"
        );
        trickle.join().unwrap();
        assert!(wait_for(0));
    }
}
