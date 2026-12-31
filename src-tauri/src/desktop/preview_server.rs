use crate::sbx;
use regex::Regex;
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
const OVER_CAPACITY_WRITE_TIMEOUT: Duration = Duration::from_millis(250);
const PERMISSIONS_POLICY: &str = "camera=(), microphone=(), geolocation=(), usb=(), serial=(), hid=(), bluetooth=(), clipboard-read=(), clipboard-write=(), display-capture=(), payment=(), fullscreen=()";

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
        if let Some(rel) = file_path.strip_prefix(&format!("{root}/")) {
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
    const HEX: &[u8; 16] = b"0123456789ABCDEF";
    let mut out = String::with_capacity(segment.len());
    for byte in segment.bytes() {
        if byte.is_ascii_alphanumeric() || matches!(byte, b'-' | b'_' | b'.' | b'~') {
            out.push(byte as char);
        } else {
            out.push('%');
            out.push(HEX[(byte >> 4) as usize] as char);
            out.push(HEX[(byte & 0x0f) as usize] as char);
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

fn percent_decode(raw: &str) -> Option<String> {
    let bytes = raw.as_bytes();
    let mut out = Vec::with_capacity(bytes.len());
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'%' {
            let hi = (bytes.get(i + 1).copied()? as char).to_digit(16)?;
            let lo = (bytes.get(i + 2).copied()? as char).to_digit(16)?;
            out.push(((hi << 4) | lo) as u8);
            i += 3;
        } else {
            out.push(bytes[i]);
            i += 1;
        }
    }
    let decoded = String::from_utf8(out).ok()?;
    (!decoded.contains('\0')).then_some(decoded)
}

fn normalize_rel_path(decoded: &str) -> Option<String> {
    if decoded.is_empty() || decoded.starts_with('/') {
        return None;
    }
    let parts: Vec<&str> = decoded.split('/').collect();
    if parts.is_empty()
        || parts
            .iter()
            .any(|p| p.is_empty() || matches!(*p, "." | ".."))
    {
        return None;
    }
    Some(parts.join("/"))
}

fn has_dot_segment(rel_path: &str) -> bool {
    rel_path.split('/').any(|s| s.starts_with('.'))
}

fn asset_mime_type(rel_path: &str) -> Option<&'static str> {
    let (_, ext) = rel_path.rsplit_once('.')?;
    match ext.to_ascii_lowercase().as_str() {
        "html" | "htm" => Some("text/html; charset=utf-8"),
        "css" => Some("text/css; charset=utf-8"),
        "js" | "mjs" => Some("text/javascript; charset=utf-8"),
        "json" | "map" => Some("application/json; charset=utf-8"),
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
        _ => None,
    }
}

fn host_matches(header_value: &str, port: u16) -> bool {
    header_value
        .trim()
        .eq_ignore_ascii_case(&format!("127.0.0.1:{port}"))
}

fn decode_css_escapes(input: &str) -> String {
    let bytes = input.as_bytes();
    let mut out = String::with_capacity(input.len());
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] != b'\\' {
            let Some(ch) = input[i..].chars().next() else {
                break;
            };
            out.push(ch);
            i += ch.len_utf8();
            continue;
        }
        i += 1;
        if i >= bytes.len() {
            break;
        }
        let hex_start = i;
        while i < bytes.len() && i - hex_start < 6 && bytes[i].is_ascii_hexdigit() {
            i += 1;
        }
        if i > hex_start {
            let cp = u32::from_str_radix(&input[hex_start..i], 16).unwrap_or(0);
            out.push(if cp == 0 {
                '\u{FFFD}'
            } else {
                char::from_u32(cp).unwrap_or('\u{FFFD}')
            });
            if bytes.get(i) == Some(&b'\r') && bytes.get(i + 1) == Some(&b'\n') {
                i += 2;
            } else if bytes
                .get(i)
                .is_some_and(|b| matches!(b, b' ' | b'\t' | b'\n' | b'\r' | 0x0c))
            {
                i += 1;
            }
        } else if bytes[i] == b'\r' && bytes.get(i + 1) == Some(&b'\n') {
            i += 2;
        } else if matches!(bytes[i], b'\n' | b'\r' | 0x0c) {
            i += 1;
        } else if let Some(ch) = input[i..].chars().next() {
            out.push(ch);
            i += ch.len_utf8();
        }
    }
    out
}

fn escape_css_quoted(value: &str) -> String {
    let mut out = String::with_capacity(value.len());
    for ch in value.chars() {
        match ch {
            '\\' => out.push_str("\\\\"),
            '"' => out.push_str("\\\""),
            '<' => out.push_str("\\3c "),
            '>' => out.push_str("\\3e "),
            '\n' => out.push_str("\\a "),
            '\r' => out.push_str("\\d "),
            '\u{000c}' => out.push_str("\\c "),
            _ => out.push(ch),
        }
    }
    out
}

fn css_token_regex() -> Option<&'static Regex> {
    static RE: OnceLock<Option<Regex>> = OnceLock::new();
    RE.get_or_init(|| {
        // Linear-time tokenizer: skip comments/strings/identifiers before rewriting `@import "..."` and `url(...)`.
        Regex::new(
            r#"(?s)/\*.*?\*/|(?P<imp>@(?i:import)(?:[\s]|/\*.*?\*/)+)(?:"(?P<idq>(?:\\(?:\r\n|.)|[^"\\\r\n])*)"|'(?P<isq>(?:\\(?:\r\n|.)|[^'\\\r\n])*)')|"(?:\\(?:\r\n|.)|[^"\\\r\n])*"|'(?:\\(?:\r\n|.)|[^'\\\r\n])*'|(?i:url)\((?:[\s]|/\*.*?\*/)*(?:"(?P<udq>(?:\\(?:\r\n|.)|[^"\\\r\n])*)"|'(?P<usq>(?:\\(?:\r\n|.)|[^'\\\r\n])*)'|(?P<uu>(?:\\[^\r\n]|[^\s"'()\\])+))(?:[\s]|/\*.*?\*/)*\)|[A-Za-z0-9_\-\u{80}-\u{10FFFF}]+"#,
        )
        .ok()
    })
    .as_ref()
}

fn rewrite_root_relative_css_url(
    raw_url: &str,
    token: &str,
    html_rel_path: &str,
) -> Option<String> {
    let trimmed = raw_url.trim();
    if !trimmed.starts_with('/') || trimmed.starts_with("//") {
        return None;
    }
    let split = trimmed.find(['?', '#']).unwrap_or(trimmed.len());
    let (path, suffix) = trimmed.split_at(split);
    if path.len() <= 1 || path.ends_with('/') || path.contains(['\\', '\0']) {
        return None;
    }
    let mut segments = Vec::new();
    for segment in path[1..].split('/') {
        if segment.is_empty() {
            return None;
        }
        let decoded = percent_decode(segment)?;
        if decoded.is_empty()
            || matches!(decoded.as_str(), "." | "..")
            || decoded.starts_with('.')
            || decoded.contains(['/', '\\'])
        {
            return None;
        }
        segments.push(decoded);
    }
    if segments.first().map(String::as_str) == Some(token) {
        return None;
    }
    let html_dir = html_rel_path.rsplit_once('/').map_or("", |(dir, _)| dir);
    let mut target = String::new();
    if !html_dir.is_empty() {
        target.push_str(&percent_encode_path(html_dir));
        target.push('/');
    }
    for (i, seg) in segments.iter().enumerate() {
        if i > 0 {
            target.push('/');
        }
        target.push_str(&percent_encode_segment(seg));
    }
    Some(format!("/{token}/{target}{suffix}"))
}

fn rewrite_css_asset(css: &[u8], token: &str, html_rel_path: &str) -> Vec<u8> {
    let (Ok(text), Some(re)) = (std::str::from_utf8(css), css_token_regex()) else {
        return css.to_vec();
    };
    let rewritten = re.replace_all(text, |caps: &regex::Captures<'_>| {
        if let Some(imp) = caps.name("imp")
            && let Some(raw) = caps.name("idq").or_else(|| caps.name("isq"))
            && let Some(rep) = rewrite_root_relative_css_url(
                &decode_css_escapes(raw.as_str()),
                token,
                html_rel_path,
            )
        {
            return format!("{}\"{}\"", imp.as_str(), escape_css_quoted(&rep));
        }
        if let Some(raw) = caps
            .name("udq")
            .or_else(|| caps.name("usq"))
            .or_else(|| caps.name("uu"))
            && let Some(rep) = rewrite_root_relative_css_url(
                &decode_css_escapes(raw.as_str()),
                token,
                html_rel_path,
            )
        {
            return format!("url(\"{}\")", escape_css_quoted(&rep));
        }
        caps[0].to_owned()
    });
    match rewritten {
        std::borrow::Cow::Borrowed(_) => css.to_vec(),
        std::borrow::Cow::Owned(s) => s.into_bytes(),
    }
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

fn write_response(
    stream: &mut TcpStream,
    port: u16,
    status: &str,
    content_type: &str,
    body: &[u8],
    cors: bool,
    head_only: bool,
) {
    let csp = preview_csp(port);
    let cors_header = if cors {
        "Access-Control-Allow-Origin: *\r\n"
    } else {
        ""
    };
    let header = format!(
        "HTTP/1.1 {status}\r\n\
         Content-Type: {content_type}\r\n\
         Content-Length: {}\r\n\
         X-Content-Type-Options: nosniff\r\n\
         Content-Security-Policy: {csp}\r\n\
         Permissions-Policy: {PERMISSIONS_POLICY}\r\n\
         Referrer-Policy: no-referrer\r\n\
         Cache-Control: no-store\r\n\
         Connection: close\r\n\
         {cors_header}\r\n",
        body.len()
    );
    let _ = stream.write_all(header.as_bytes());
    if !head_only && !body.is_empty() {
        let _ = stream.write_all(body);
    }
    let _ = stream.flush();
}

fn write_error(
    stream: &mut TcpStream,
    port: u16,
    status: &str,
    body: &[u8],
    cors: bool,
    head: bool,
) {
    write_response(
        stream,
        port,
        status,
        "text/plain; charset=utf-8",
        body,
        cors,
        head,
    );
}

fn reject_over_capacity(mut stream: TcpStream, port: u16) {
    // Drain any buffered request bytes so the client reads 503 instead of hitting TCP RST.
    if stream.set_nonblocking(true).is_ok() {
        let (mut drain, mut total) = ([0u8; 1024], 0usize);
        while total < MAX_REQUEST_BYTES {
            match stream.read(&mut drain) {
                Ok(0) | Err(_) => break,
                Ok(n) => total += n,
            }
        }
        let _ = stream.set_nonblocking(false);
    }
    let _ = stream.set_write_timeout(Some(OVER_CAPACITY_WRITE_TIMEOUT));
    write_error(
        &mut stream,
        port,
        "503 Service Unavailable",
        b"Service Unavailable",
        false,
        false,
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
        let n = stream.read(&mut chunk).ok()?;
        if n == 0 {
            return None;
        }
        buf.extend_from_slice(&chunk[..n]);
        if buf.windows(4).any(|w| w == b"\r\n\r\n") {
            return String::from_utf8(buf).ok();
        }
        if buf.len() >= MAX_REQUEST_BYTES {
            return None;
        }
    }
}

fn handle_connection(store: &PreviewStore, mut stream: TcpStream, port: u16) {
    let _ = stream.set_read_timeout(Some(store.io_timeout));
    let _ = stream.set_write_timeout(Some(store.io_timeout));

    let Some(raw) = read_http_request(&mut stream, store.io_timeout) else {
        return write_error(
            &mut stream,
            port,
            "400 Bad Request",
            b"Bad Request",
            false,
            false,
        );
    };
    let mut lines = raw.split("\r\n");
    let mut parts = lines.next().unwrap_or_default().split_whitespace();
    let (Some(method), Some(target), Some(_)) = (parts.next(), parts.next(), parts.next()) else {
        return write_error(
            &mut stream,
            port,
            "400 Bad Request",
            b"Bad Request",
            false,
            false,
        );
    };
    let head = match method {
        "GET" => false,
        "HEAD" => true,
        _ => {
            return write_error(
                &mut stream,
                port,
                "405 Method Not Allowed",
                b"Method Not Allowed",
                false,
                false,
            );
        }
    };
    let host_ok = lines
        .take_while(|line| !line.is_empty())
        .find_map(|line| {
            let (name, value) = line.split_once(':')?;
            name.trim().eq_ignore_ascii_case("host").then_some(value)
        })
        .is_some_and(|h| host_matches(h, port));
    if !host_ok {
        return write_error(
            &mut stream,
            port,
            "403 Forbidden",
            b"Forbidden",
            false,
            head,
        );
    }

    let path_only = target.split(['?', '#']).next().unwrap_or(target);
    let Some(stripped) = path_only.strip_prefix('/') else {
        return write_error(
            &mut stream,
            port,
            "400 Bad Request",
            b"Bad Request",
            false,
            head,
        );
    };
    let Some((token, raw_rel)) = stripped.split_once('/') else {
        return write_error(
            &mut stream,
            port,
            "404 Not Found",
            b"Not Found",
            false,
            head,
        );
    };
    if Uuid::parse_str(token).is_err() {
        return write_error(
            &mut stream,
            port,
            "404 Not Found",
            b"Not Found",
            false,
            head,
        );
    }
    let Some(decoded_rel) = percent_decode(raw_rel) else {
        return write_error(
            &mut stream,
            port,
            "400 Bad Request",
            b"Bad Request",
            false,
            head,
        );
    };
    let Some(rel_path) = normalize_rel_path(&decoded_rel) else {
        return write_error(
            &mut stream,
            port,
            "403 Forbidden",
            b"Forbidden",
            false,
            head,
        );
    };

    let entry = {
        let Ok(state) = store.state.lock() else {
            return write_error(
                &mut stream,
                port,
                "500 Internal Server Error",
                b"Internal Server Error",
                false,
                head,
            );
        };
        state.entries.get(token).map(|e| {
            (
                e.host.clone(),
                e.root_dir.clone(),
                e.html_rel_path.clone(),
                (rel_path == e.html_rel_path).then(|| e.html.clone()),
            )
        })
    };
    let Some((host, root_dir, html_rel_path, main_html)) = entry else {
        return write_error(
            &mut stream,
            port,
            "404 Not Found",
            b"Not Found",
            false,
            head,
        );
    };

    if let Some(html) = main_html {
        return write_response(
            &mut stream,
            port,
            "200 OK",
            "text/html; charset=utf-8",
            html.as_bytes(),
            false,
            head,
        );
    }
    if has_dot_segment(&rel_path) {
        return write_error(&mut stream, port, "403 Forbidden", b"Forbidden", true, head);
    }
    let Some(mime) = asset_mime_type(&rel_path) else {
        return write_error(&mut stream, port, "403 Forbidden", b"Forbidden", true, head);
    };
    match ssh::preview_in_root(&host, &root_dir, &rel_path, MAX_ASSET_BYTES + 1) {
        Ok(bytes) if bytes.len() > MAX_ASSET_BYTES => {
            write_error(
                &mut stream,
                port,
                "413 Payload Too Large",
                b"Asset too large",
                true,
                head,
            );
        }
        Ok(bytes) => {
            let body = if mime == "text/css; charset=utf-8" {
                rewrite_css_asset(&bytes, token, &html_rel_path)
            } else {
                bytes
            };
            write_response(&mut stream, port, "200 OK", mime, &body, true, head);
        }
        Err(_) => write_error(&mut stream, port, "404 Not Found", b"Not Found", true, head),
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
                    let Ok(stream) = incoming else { continue };
                    if store.active_connections.fetch_add(1, Ordering::AcqRel)
                        >= MAX_CONCURRENT_CONNECTIONS
                    {
                        store.active_connections.fetch_sub(1, Ordering::AcqRel);
                        reject_over_capacity(stream, port);
                        continue;
                    }
                    let worker = Arc::clone(&store);
                    if std::thread::Builder::new()
                        .name("sandy-html-preview-req".into())
                        .spawn(move || {
                            let _guard = ConnectionGuard(&worker.active_connections);
                            handle_connection(&worker, stream, port);
                        })
                        .is_err()
                    {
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
        super::files::validate_target_path(file_path)?;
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
            let id = existing_id
                .filter(|id| Uuid::parse_str(id).is_ok() && state.entries.contains_key(*id))
                .map_or_else(|| Uuid::new_v4().to_string(), str::to_owned);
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
                let Some(oldest) = state
                    .entries
                    .iter()
                    .min_by_key(|(_, e)| e.seq)
                    .map(|(k, _)| k.clone())
                else {
                    break;
                };
                state.entries.remove(&oldest);
            }
            id
        };

        Ok(HtmlPreviewHandle {
            url: format!(
                "http://127.0.0.1:{port}/{token}/{}",
                percent_encode_path(&html_rel_path)
            ),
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

    fn http_roundtrip(port: u16, req: &str) -> String {
        let mut s = TcpStream::connect(("127.0.0.1", port)).unwrap();
        s.set_read_timeout(Some(Duration::from_secs(2))).unwrap();
        s.write_all(req.as_bytes()).unwrap();
        let mut resp = String::new();
        s.read_to_string(&mut resp).unwrap();
        resp
    }

    #[test]
    fn enforces_host_path_mime_csp_and_utf16_bounds() {
        assert!(host_matches(" 127.0.0.1:43210 ", 43210));
        for bad in ["localhost:43210", "127.0.0.1:12345", "evil.example:43210"] {
            assert!(!host_matches(bad, 43210));
        }
        assert_eq!(
            normalize_rel_path("assets/logo.png"),
            Some("assets/logo.png".into())
        );
        for bad in ["../secret", "assets/../secret", "/abs.png"] {
            assert_eq!(normalize_rel_path(bad), None);
        }
        assert!(
            has_dot_segment(".env")
                && has_dot_segment("assets/.git/config")
                && !has_dot_segment("assets/logo.png")
        );
        assert_eq!(
            asset_mime_type("app.js"),
            Some("text/javascript; charset=utf-8")
        );
        assert_eq!(asset_mime_type("logo.PNG"), Some("image/png"));
        assert_eq!(asset_mime_type("id_rsa"), None);

        let name = "assets/back\\slash.txt";
        assert_eq!(percent_decode(&percent_encode_path(name)).unwrap(), name);

        let csp = preview_csp(45678);
        assert!(csp.contains(
            "script-src 'unsafe-inline' 'unsafe-eval' https: data: blob: http://127.0.0.1:45678"
        ));
        assert!(csp.contains("connect-src https:;") && !csp.contains("connect-src https: http:"));
        assert!(
            csp.contains("object-src 'none'")
                && csp.contains("base-uri 'none'")
                && csp.contains("form-action 'none'")
        );

        let odd_emoji = format!("{}{}", "a".repeat(MAX_HTML_CHARS - 1), "😀");
        assert_eq!(bound_html(odd_emoji), "a".repeat(MAX_HTML_CHARS - 1));
        assert_eq!(
            bound_html(format!("{}z", "😀".repeat(MAX_HTML_CHARS / 2)))
                .encode_utf16()
                .count(),
            MAX_HTML_CHARS
        );
    }

    #[test]
    fn serves_html_without_cors_assets_with_cors_and_rejects_bad_host() {
        let store = Arc::new(PreviewStore::default());
        let port = store.ensure_started().unwrap();
        let token = Uuid::new_v4().to_string();
        store.state.lock().unwrap().entries.insert(
            token.clone(),
            PreviewEntry {
                seq: 1,
                host: "unused.sbx".into(),
                root_dir: "/workspace".into(),
                html_rel_path: "index.html".into(),
                html: "<h1>Hello Preview</h1>".into(),
            },
        );

        let resp = http_roundtrip(
            port,
            &format!("GET /{token}/index.html HTTP/1.1\r\nHost: 127.0.0.1:{port}\r\n\r\n"),
        );
        assert!(resp.starts_with("HTTP/1.1 200 OK\r\n"));
        assert!(resp.contains("Content-Type: text/html; charset=utf-8"));
        assert!(
            resp.contains("Content-Security-Policy:")
                && resp.contains("Referrer-Policy: no-referrer")
        );
        assert!(
            !resp
                .to_ascii_lowercase()
                .contains("access-control-allow-origin")
        );
        assert!(resp.ends_with("<h1>Hello Preview</h1>"));

        let bad_host = http_roundtrip(
            port,
            &format!("GET /{token}/index.html HTTP/1.1\r\nHost: evil.example:{port}\r\n\r\n"),
        );
        assert!(bad_host.starts_with("HTTP/1.1 403 Forbidden\r\n"));

        let listener = TcpListener::bind(("127.0.0.1", 0)).unwrap();
        let p = listener.local_addr().unwrap().port();
        let mut client = TcpStream::connect(("127.0.0.1", p)).unwrap();
        let (mut server, _) = listener.accept().unwrap();
        write_response(
            &mut server,
            p,
            "200 OK",
            "text/javascript; charset=utf-8",
            b"ok",
            true,
            false,
        );
        drop(server);
        let mut asset = String::new();
        client.read_to_string(&mut asset).unwrap();
        assert!(asset.contains("Access-Control-Allow-Origin: *") && asset.ends_with("\r\n\r\nok"));
    }

    #[test]
    fn rewrites_root_relative_css_urls_safely() {
        let token = Uuid::new_v4().to_string();
        let css = [
            "@import \"/css/base.css?v=1\";",
            "@import /*comment*/ '/css/theme.css' screen;",
            "@IMPORT url(/css/fonts.css);",
            ".ok { background: url(\"/img/bg.png\"); }",
            ".unquoted { background: url(/img/logo.png#top); }",
            ".escaped { background: url(\"/img/a\\29 b.png\"); }",
            ".remote { background: url(https://cdn.example.com/x.png); }",
            ".protocol { background: url(//cdn.example.com/y.png); }",
            ".relative { background: url(./local.png); }",
            ".data { background: url(data:image/png;base64,AAAA); }",
            ".text { content: \"url(/keep.png)\"; }",
            "/* url(/keep.png) */",
            ".other { background: myurl(/keep.png); }",
            ".traversal { background: url(/../secret.png); }",
            ".dotfile { background: url(/assets/.hidden.png); }",
            ".encoded { background: url(/assets%2Fnested.png); }",
        ]
        .join("\n");
        let text = String::from_utf8(rewrite_css_asset(css.as_bytes(), &token, "site/index.html"))
            .unwrap();
        let prefix = format!("/{token}/site");
        for expected in [
            format!("@import \"{prefix}/css/base.css?v=1\";"),
            format!("@import /*comment*/ \"{prefix}/css/theme.css\" screen;"),
            format!("@IMPORT url(\"{prefix}/css/fonts.css\");"),
            format!("url(\"{prefix}/img/bg.png\")"),
            format!("url(\"{prefix}/img/logo.png#top\")"),
            format!("url(\"{prefix}/img/a%29b.png\")"),
            "url(https://cdn.example.com/x.png)".into(),
            "url(//cdn.example.com/y.png)".into(),
            "url(./local.png)".into(),
            "url(data:image/png;base64,AAAA)".into(),
            "content: \"url(/keep.png)\";".into(),
            "/* url(/keep.png) */".into(),
            "myurl(/keep.png)".into(),
            "url(/../secret.png)".into(),
            "url(/assets/.hidden.png)".into(),
            "url(/assets%2Fnested.png)".into(),
        ] {
            assert!(text.contains(&expected), "missing {expected} in:\n{text}");
        }
        assert_eq!(
            escape_css_quoted("</style><script>\"\\"),
            "\\3c /style\\3e \\3c script\\3e \\\"\\\\"
        );
        let invalid = b"a{background:url(/logo.svg)\xff}";
        assert_eq!(rewrite_css_asset(invalid, &token, "index.html"), invalid);
    }

    #[test]
    fn enforces_capacity_503_and_request_deadline() {
        let store = Arc::new(PreviewStore {
            io_timeout: Duration::from_millis(150),
            ..PreviewStore::default()
        });
        let port = store.ensure_started().unwrap();
        let wait_for = |n: usize| {
            let start = Instant::now();
            while start.elapsed() < Duration::from_secs(2) {
                if store.active_connections.load(Ordering::Acquire) == n {
                    return true;
                }
                std::thread::sleep(Duration::from_millis(5));
            }
            false
        };

        let mut held = Vec::new();
        for _ in 0..MAX_CONCURRENT_CONNECTIONS {
            let mut c = TcpStream::connect(("127.0.0.1", port)).unwrap();
            c.write_all(b"GET / HTTP/1.1\r\nHost: 127.0.0.1").unwrap();
            held.push(c);
        }
        assert!(wait_for(MAX_CONCURRENT_CONNECTIONS));
        let overflow = http_roundtrip(port, "GET / HTTP/1.1\r\nHost: 127.0.0.1\r\n\r\n");
        assert!(overflow.starts_with("HTTP/1.1 503 Service Unavailable\r\n"));
        assert!(overflow.ends_with("\r\n\r\nService Unavailable"));
        drop(held);
        assert!(wait_for(0));

        // Trickled incomplete request must release its worker after io_timeout.
        let mut client = TcpStream::connect(("127.0.0.1", port)).unwrap();
        client
            .write_all(b"GET / HTTP/1.1\r\nHost: 127.0.0.1")
            .unwrap();
        assert!(wait_for(1));
        let trickle = std::thread::spawn(move || {
            for _ in 0..40 {
                if client.write_all(b"X").is_err() {
                    break;
                }
                std::thread::sleep(Duration::from_millis(20));
            }
        });
        assert!(wait_for(0));
        trickle.join().unwrap();
    }
}
