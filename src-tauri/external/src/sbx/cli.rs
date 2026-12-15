//! Discovery of the native `sbx` executable and the generic command runner.

use std::collections::VecDeque;
use std::fmt;
use std::io::{self, BufRead, BufReader, Read, Write};
use std::path::PathBuf;
use std::process::{Child, Command, ExitStatus, Output, Stdio};
use std::sync::mpsc;
use std::time::{Duration, Instant};

pub const SBX_COMMAND: &str = "sbx";

/// Default timeout for one read-only `sbx` command (`ls`, `diagnose`,
/// `settings`, `secret ls`, `daemon status`, `mcp ls`/`inspect`). Keeps a
/// wedged CLI from hanging the splash window or poisoning deduplicated reads,
/// while staying strictly below the 30 s UI action timeout.
pub const READ_DEADLINE: Duration = Duration::from_secs(20);

/// End-to-end deadline for composite read workflows (setup checks, MCP
/// attachment scans across multiple sandboxes), leaving margin below the 35 s
/// frontend safety net so the backend's own error reaches the UI.
pub const COMPOSITE_READ_DEADLINE: Duration = Duration::from_secs(25);

const PIPE_GRACE: Duration = Duration::from_millis(200);

/// Maximum bytes retained for a single streamed stdout line before keeping its
/// leading prefix and trailing suffix on UTF-8 boundaries.
pub const MAX_STREAM_LINE_BYTES: usize = 8 * 1024;

/// Maximum bytes retained in the returned `Captured.stdout` / `Captured.stderr`
/// diagnostic tails from streaming commands.
pub const MAX_CAPTURED_TAIL_BYTES: usize = 64 * 1024;

/// Maximum streamed lines forwarded per window before coalescing to the latest
/// line so a high-rate flood cannot saturate IPC while keeping the newest
/// output and activity heartbeats flowing indefinitely.
const STREAM_WINDOW: Duration = Duration::from_millis(100);
const STREAM_BURST_LINES: usize = 200;

/// Locate the native `sbx` executable.
///
/// A PATH shim is never invoked through a shell: workspace paths and
/// environment values can contain shell metacharacters even when sandbox
/// names have been validated.
pub fn sbx_executable() -> Result<PathBuf, Error> {
    // Prefer the native executable over a PATH shim.
    let mut candidates = Vec::new();
    #[cfg(windows)]
    if let Ok(path) = which::which("sbx.exe") {
        candidates.push(path);
    }
    if let Ok(path) = which::which(SBX_COMMAND) {
        #[cfg(windows)]
        let path = if path
            .extension()
            .and_then(|e| e.to_str())
            .is_some_and(|e| e.eq_ignore_ascii_case("cmd") || e.eq_ignore_ascii_case("bat"))
        {
            path.with_extension("exe")
        } else {
            path
        };
        candidates.push(path);
    }
    candidates.extend(standard_sbx_locations());
    first_executable(&candidates).ok_or_else(|| {
        Error::NotFound(
            "Native sbx executable not found. Install sbx in its standard location or add it to PATH (Windows requires sbx.exe, not a shell shim).".to_string(),
        )
    })
}

pub fn first_executable(candidates: &[PathBuf]) -> Option<PathBuf> {
    candidates.iter().find_map(|path| which::which(path).ok())
}

fn standard_sbx_locations() -> Vec<PathBuf> {
    // Finder apps do not inherit a shell's Homebrew PATH. Do not launch a
    // login shell or mutate the application's global environment to find sbx.
    #[cfg(target_os = "macos")]
    {
        vec!["/opt/homebrew/bin/sbx".into(), "/usr/local/bin/sbx".into()]
    }
    #[cfg(windows)]
    {
        // Documented per-user and machine MSI locations; this also finds a
        // just-installed CLI before Sandy has inherited an updated PATH.
        ["LOCALAPPDATA", "ProgramFiles"]
            .into_iter()
            .filter_map(std::env::var_os)
            .map(|root| PathBuf::from(root).join("DockerSandboxes/bin/sbx.exe"))
            .collect()
    }
    #[cfg(not(any(target_os = "macos", windows)))]
    {
        Vec::new()
    }
}

pub fn is_sbx_installed() -> bool {
    sbx_executable().is_ok()
}

/// Suppress the console window Windows would otherwise allocate for a
/// console-subsystem child. Release builds run without a console
/// (`windows_subsystem = "windows"`), so every captured child would briefly
/// flash a new terminal on screen. Only for background/captured processes;
/// an interactive terminal must stay visible.
///
/// Builder-chain method returning `&mut Command`, mirroring
/// `CommandExt::creation_flags`, which it wraps on Windows. Because std's
/// builder methods also return `&mut Command`, a chain using this must end
/// in an owning call (`.spawn()`, `.output()`, ...) or the chain's value
/// borrows a temporary that dies at the end of the statement (E0716).
pub trait HideConsole {
    fn hide_console(&mut self) -> &mut Self;
}

#[cfg(windows)]
impl HideConsole for Command {
    fn hide_console(&mut self) -> &mut Self {
        use std::os::windows::process::CommandExt;

        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        self.creation_flags(CREATE_NO_WINDOW);
        self
    }
}

#[cfg(not(windows))]
impl HideConsole for Command {
    fn hide_console(&mut self) -> &mut Self {
        self
    }
}

fn command(args: &[&str]) -> Result<Command, Error> {
    let mut command = Command::new(sbx_executable()?);
    command.args(args).hide_console();
    Ok(command)
}

/// A finished CLI process. Both streams are decoded lossily so a CLI that
/// writes non-UTF-8 diagnostics never loses the rest of its output.
#[derive(Debug)]
pub struct Captured {
    pub status: ExitStatus,
    pub stdout: String,
    pub stderr: String,
}

impl From<Output> for Captured {
    fn from(output: Output) -> Self {
        Self {
            status: output.status,
            stdout: String::from_utf8_lossy(&output.stdout).to_string(),
            stderr: String::from_utf8_lossy(&output.stderr).to_string(),
        }
    }
}

/// Failure to locate, start, feed, or read an `sbx` process.
///
/// Exit status is deliberately not part of this error: a nonzero exit is a
/// normal CLI result whose stdout/stderr the caller interprets (and redacts)
/// according to the command that ran.
#[derive(Debug)]
pub enum Error {
    NotFound(String),
    Spawn(std::io::Error),
    MissingPipe,
    Stdin(std::io::Error),
    Wait(std::io::Error),
    StreamRead {
        source: std::io::Error,
        stderr: String,
    },
    StreamWait {
        source: std::io::Error,
        stderr: String,
    },
    TimedOut(Duration),
}

impl fmt::Display for Error {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::NotFound(message) => f.write_str(message),
            Self::Spawn(source) => write!(f, "failed to run {SBX_COMMAND}: {source}"),
            Self::MissingPipe => write!(f, "{SBX_COMMAND} produced no pipe handles"),
            Self::Stdin(source) => {
                write!(f, "failed to write {SBX_COMMAND} input: {source}")
            }
            Self::Wait(source) => write!(f, "failed to wait for {SBX_COMMAND}: {source}"),
            Self::StreamRead { source, .. } => {
                write!(f, "failed to read {SBX_COMMAND} output: {source}")
            }
            Self::StreamWait { source, .. } => {
                write!(f, "failed to wait for {SBX_COMMAND}: {source}")
            }
            Self::TimedOut(duration) => {
                let secs = duration.as_secs().max(1);
                write!(
                    f,
                    "{SBX_COMMAND} did not answer within {secs}s. Check that Docker Sandboxes is running and try again."
                )
            }
        }
    }
}

impl std::error::Error for Error {
    fn source(&self) -> Option<&(dyn std::error::Error + 'static)> {
        match self {
            Self::Spawn(source)
            | Self::Stdin(source)
            | Self::Wait(source)
            | Self::StreamRead { source, .. }
            | Self::StreamWait { source, .. } => Some(source),
            Self::NotFound(_) | Self::MissingPipe | Self::TimedOut(_) => None,
        }
    }
}

/// Ensures a spawned child is always killed and reaped on every early return,
/// timeout, or `try_wait` error.
struct ChildGuard(Option<Child>);

impl ChildGuard {
    fn new(child: Child) -> Self {
        Self(Some(child))
    }

    fn as_mut(&mut self) -> Option<&mut Child> {
        self.0.as_mut()
    }

    fn disarm(&mut self) {
        self.0 = None;
    }

    fn terminate(&mut self) {
        if let Some(mut child) = self.0.take() {
            let _ = child.kill();
            let _ = child.wait();
        }
    }
}

impl Drop for ChildGuard {
    fn drop(&mut self) {
        self.terminate();
    }
}

fn spawn_drain<R: Read + Send + 'static>(mut pipe: R) -> mpsc::Receiver<Vec<u8>> {
    let (tx, rx) = mpsc::channel();
    std::thread::spawn(move || {
        let mut bytes = Vec::new();
        let _ = pipe.read_to_end(&mut bytes);
        let _ = tx.send(bytes);
    });
    rx
}

/// Run `sbx` with args, capturing stdout and stderr separately.
///
/// A nonzero exit is returned in [`Captured::status`]; only process-level
/// failures become [`Error`].
pub fn capture(args: &[&str]) -> Result<Captured, Error> {
    output(args).map(Captured::from)
}

/// Run `sbx` with args under a hard wall-clock deadline, killing and reaping
/// the child if it does not exit in time.
pub fn capture_within(args: &[&str], deadline: Duration) -> Result<Captured, Error> {
    output_within(args, deadline).map(Captured::from)
}

/// JSON consumers need the original bytes so invalid UTF-8 is not silently replaced.
pub fn output(args: &[&str]) -> Result<Output, Error> {
    command(args)?.output().map_err(Error::Spawn)
}

/// Like [`output`], but stops and reaps the child if it does not exit within
/// `deadline`. Uses short adaptive polling so normal fast commands add less
/// than a millisecond of overhead.
pub fn output_within(args: &[&str], deadline: Duration) -> Result<Output, Error> {
    if deadline.is_zero() {
        return Err(Error::TimedOut(deadline));
    }
    let mut child = command(args)?
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(Error::Spawn)?;
    let stdout_rx = child
        .stdout
        .take()
        .map(spawn_drain)
        .ok_or(Error::MissingPipe)?;
    let stderr_rx = child
        .stderr
        .take()
        .map(spawn_drain)
        .ok_or(Error::MissingPipe)?;
    let mut guard = ChildGuard::new(child);
    let stop_at = Instant::now() + deadline;
    let mut poll = Duration::from_millis(1);
    let status = loop {
        let exited = guard
            .as_mut()
            .ok_or(Error::MissingPipe)?
            .try_wait()
            .map_err(Error::Wait)?;
        if let Some(status) = exited {
            guard.disarm();
            break status;
        }
        let Some(remaining) = stop_at.checked_duration_since(Instant::now()) else {
            guard.terminate();
            let _ = stdout_rx.recv_timeout(PIPE_GRACE);
            let _ = stderr_rx.recv_timeout(PIPE_GRACE);
            return Err(Error::TimedOut(deadline));
        };
        std::thread::sleep(poll.min(remaining));
        poll = (poll * 2).min(Duration::from_millis(20));
    };
    let stdout = stdout_rx.recv_timeout(PIPE_GRACE).unwrap_or_default();
    let stderr = stderr_rx.recv_timeout(PIPE_GRACE).unwrap_or_default();
    Ok(Output {
        status,
        stdout,
        stderr,
    })
}

/// Run `sbx` with `stdin` piped to the process, capturing both output streams.
/// Values that must not become CLI arguments (secret values) travel this way.
pub fn capture_stdin(args: &[&str], stdin: &str) -> Result<Captured, Error> {
    let mut child = command(args)?
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(Error::Spawn)?;
    // Write fully before reading: `sbx secret set` reads stdin to EOF before
    // producing output, so the pipe cannot deadlock.
    let written = child
        .stdin
        .take()
        .ok_or(Error::MissingPipe)?
        .write_all(stdin.as_bytes());
    // A child rejecting input can close stdin early; always reap it.
    let output = child.wait_with_output();
    written.map_err(Error::Stdin)?;
    output.map(Captured::from).map_err(Error::Wait)
}

/// Fixed-capacity UTF-8 tail buffer that retains the newest bytes up to `cap`.
struct TailBuffer {
    cap: usize,
    bytes: VecDeque<u8>,
    truncated: bool,
}

impl TailBuffer {
    fn new(cap: usize) -> Self {
        Self {
            cap,
            bytes: VecDeque::new(),
            truncated: false,
        }
    }

    fn push_bytes(&mut self, slice: &[u8]) {
        if self.cap == 0 || slice.is_empty() {
            return;
        }
        if slice.len() >= self.cap {
            self.bytes.clear();
            self.bytes.extend(&slice[slice.len() - self.cap..]);
            self.truncated = true;
            return;
        }
        let overflow = self
            .bytes
            .len()
            .saturating_add(slice.len())
            .saturating_sub(self.cap);
        if overflow > 0 {
            self.bytes.drain(..overflow);
            self.truncated = true;
        }
        self.bytes.extend(slice);
    }

    fn into_string(mut self) -> String {
        // When earlier bytes were dropped, advance to the next UTF-8 lead byte
        // (and next newline if present) so the returned tail starts cleanly.
        if self.truncated {
            while let Some(&first) = self.bytes.front() {
                if (first & 0b1100_0000) != 0b1000_0000 {
                    break;
                }
                self.bytes.pop_front();
            }
        }
        let raw: Vec<u8> = self.bytes.into_iter().collect();
        let text = String::from_utf8_lossy(&raw).into_owned();
        if self.truncated {
            format!("…\n{text}")
        } else {
            text
        }
    }
}

/// Bounded line accumulator that keeps a line's head and tail when a single
/// line without `\n` exceeds `cap`.
struct BoundedLine {
    cap: usize,
    head_cap: usize,
    tail_cap: usize,
    head: Vec<u8>,
    tail: VecDeque<u8>,
    truncated: bool,
}

impl BoundedLine {
    fn new(cap: usize) -> Self {
        let head_cap = cap / 2;
        let tail_cap = cap.saturating_sub(head_cap);
        Self {
            cap,
            head_cap,
            tail_cap,
            head: Vec::new(),
            tail: VecDeque::new(),
            truncated: false,
        }
    }

    fn push(&mut self, bytes: &[u8]) {
        for &byte in bytes {
            if !self.truncated && self.head.len() < self.cap {
                self.head.push(byte);
            } else {
                if !self.truncated {
                    self.truncated = true;
                    let overflow = self.head.split_off(self.head_cap);
                    for b in overflow {
                        if self.tail.len() == self.tail_cap {
                            self.tail.pop_front();
                        }
                        self.tail.push_back(b);
                    }
                }
                if self.tail_cap > 0 {
                    if self.tail.len() == self.tail_cap {
                        self.tail.pop_front();
                    }
                    self.tail.push_back(byte);
                }
            }
        }
    }

    fn is_empty(&self) -> bool {
        self.head.is_empty() && self.tail.is_empty()
    }

    fn finish(&mut self) -> String {
        if !self.truncated {
            let mut raw = std::mem::take(&mut self.head);
            if raw.last() == Some(&b'\r') {
                raw.pop();
            }
            return String::from_utf8_lossy(&raw).into_owned();
        }
        let head_raw = std::mem::take(&mut self.head);
        let mut tail_raw: Vec<u8> = std::mem::take(&mut self.tail).into_iter().collect();
        self.truncated = false;
        if tail_raw.last() == Some(&b'\r') {
            tail_raw.pop();
        }
        // Trim any partial UTF-8 sequence at the cut boundary.
        let mut head_end = head_raw.len();
        while head_end > 0 && std::str::from_utf8(&head_raw[..head_end]).is_err() {
            head_end -= 1;
        }
        let mut tail_start = 0;
        while tail_start < tail_raw.len() && (tail_raw[tail_start] & 0b1100_0000) == 0b1000_0000 {
            tail_start += 1;
        }
        let head = String::from_utf8_lossy(&head_raw[..head_end]);
        let tail = String::from_utf8_lossy(&tail_raw[tail_start..]);
        format!("{head}…{tail}")
    }
}

/// Read lines from `reader` with a hard per-line byte bound, retrying `EINTR`
/// so signals never abort or deadlock a launch stream.
fn for_each_bounded_line(
    mut reader: impl BufRead,
    max_line_bytes: usize,
    mut on_line: impl FnMut(String),
) -> io::Result<()> {
    let mut line = BoundedLine::new(max_line_bytes);
    loop {
        let available = match reader.fill_buf() {
            Ok(buf) => buf,
            Err(error) if error.kind() == io::ErrorKind::Interrupted => continue,
            Err(error) => return Err(error),
        };
        if available.is_empty() {
            if !line.is_empty() {
                on_line(line.finish());
            }
            return Ok(());
        }
        let consumed = if let Some(newline) = available.iter().position(|&b| b == b'\n') {
            line.push(&available[..newline]);
            on_line(line.finish());
            newline + 1
        } else {
            line.push(available);
            available.len()
        };
        reader.consume(consumed);
    }
}

/// Drain `reader` completely (retrying `EINTR`) while retaining only the
/// newest `max_bytes` so a chatty subprocess cannot exhaust memory or block on
/// a full pipe.
fn read_bounded_tail(mut reader: impl Read, max_bytes: usize) -> String {
    let mut tail = TailBuffer::new(max_bytes);
    let mut buf = [0u8; 8192];
    loop {
        match reader.read(&mut buf) {
            Ok(0) => break,
            Ok(n) => tail.push_bytes(&buf[..n]),
            Err(error) if error.kind() == io::ErrorKind::Interrupted => continue,
            Err(_) => break,
        }
    }
    tail.into_string()
}

/// Sliding-window rate limiter for streaming callbacks. Forwards up to
/// `burst` lines per `window` directly; during a flood, retains the latest
/// suppressed line and flushes it once the window turns over (and on finish)
/// so the live tail and idle-timeout heartbeats stay alive for arbitrarily
/// long builds without saturating IPC.
struct StreamForwarder<'a> {
    callback: &'a mut dyn FnMut(&str),
    window: Duration,
    burst: usize,
    window_start: Instant,
    sent_in_window: usize,
    pending_tail: Option<String>,
}

impl<'a> StreamForwarder<'a> {
    fn new(callback: &'a mut dyn FnMut(&str), window: Duration, burst: usize) -> Self {
        Self {
            callback,
            window,
            burst,
            window_start: Instant::now(),
            sent_in_window: 0,
            pending_tail: None,
        }
    }

    fn push(&mut self, text: &str) {
        let now = Instant::now();
        if now.duration_since(self.window_start) >= self.window {
            self.window_start = now;
            self.sent_in_window = 0;
            if let Some(previous) = self.pending_tail.take() {
                (self.callback)(&previous);
                self.sent_in_window += 1;
            }
        }
        if self.sent_in_window < self.burst {
            (self.callback)(text);
            self.sent_in_window += 1;
        } else {
            self.pending_tail = Some(text.to_string());
        }
    }

    fn flush(&mut self) {
        if let Some(last) = self.pending_tail.take() {
            (self.callback)(&last);
        }
    }
}

/// Run `sbx` with args, streaming stdout lines to a callback with bounded line
/// lengths, bounded diagnostic tails, and rate-limited IPC forwarding so
/// verbose builds stay responsive while keeping the newest lines visible.
pub fn capture_lines(args: &[&str], line: &mut dyn FnMut(&str)) -> Result<Captured, Error> {
    let mut child = command(args)?
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(Error::Spawn)?;
    let stderr_thread = child.stderr.take().map(|handle| {
        std::thread::spawn(move || read_bounded_tail(handle, MAX_CAPTURED_TAIL_BYTES))
    });
    let stdout = child.stdout.take().ok_or(Error::MissingPipe)?;
    let mut stdout_tail = TailBuffer::new(MAX_CAPTURED_TAIL_BYTES);
    let mut forwarder = StreamForwarder::new(line, STREAM_WINDOW, STREAM_BURST_LINES);
    let read_result =
        for_each_bounded_line(BufReader::new(stdout), MAX_STREAM_LINE_BYTES, |text| {
            forwarder.push(&text);
            stdout_tail.push_bytes(text.as_bytes());
            stdout_tail.push_bytes(b"\n");
        });
    forwarder.flush();
    // When reading failed the stderr thread may still be draining; join it
    // before returning so no diagnostics are lost.
    let stderr = stderr_thread
        .and_then(|thread| thread.join().ok())
        .unwrap_or_default();
    let status = child.wait();
    match read_result {
        Ok(()) => {
            let status = status.map_err(|source| Error::StreamWait {
                source,
                stderr: stderr.clone(),
            })?;
            Ok(Captured {
                status,
                stdout: stdout_tail.into_string(),
                stderr,
            })
        }
        Err(source) => Err(Error::StreamRead { source, stderr }),
    }
}

#[cfg(test)]
#[allow(clippy::unwrap_used, clippy::expect_used)]
mod tests {
    use super::{
        MAX_CAPTURED_TAIL_BYTES, MAX_STREAM_LINE_BYTES, StreamForwarder, first_executable,
        for_each_bounded_line, read_bounded_tail,
    };
    use std::io::Cursor;
    use std::path::PathBuf;
    use std::time::Duration;

    #[test]
    fn only_executable_candidates_are_selected() {
        let candidates = vec![PathBuf::from("/definitely/not/here/sbx")];
        assert_eq!(first_executable(&candidates), None);
    }

    #[test]
    fn bounded_line_caps_huge_single_line_keeping_head_and_tail() {
        let huge = format!("START-{}END\n", "x".repeat(MAX_STREAM_LINE_BYTES * 4));
        let mut seen = Vec::new();
        for_each_bounded_line(
            Cursor::new(huge.as_bytes()),
            MAX_STREAM_LINE_BYTES,
            |line| {
                seen.push(line);
            },
        )
        .unwrap();
        assert_eq!(seen.len(), 1);
        assert!(seen[0].starts_with("START-"));
        assert!(seen[0].ends_with("END"));
        assert!(seen[0].len() <= MAX_STREAM_LINE_BYTES + 4);
    }

    #[test]
    fn read_bounded_tail_keeps_newest_bytes_under_cap() {
        let payload = format!("{}FINAL-ERROR\n", "z".repeat(MAX_CAPTURED_TAIL_BYTES * 3));
        let tail = read_bounded_tail(Cursor::new(payload.as_bytes()), MAX_CAPTURED_TAIL_BYTES);
        assert!(tail.len() <= MAX_CAPTURED_TAIL_BYTES + 4);
        assert!(tail.ends_with("FINAL-ERROR\n"));
        assert!(tail.starts_with('…'));
    }

    #[test]
    fn stream_forwarder_rate_limits_burst_and_still_flushes_latest_tail() {
        let mut forwarded = Vec::new();
        {
            let mut cb = |text: &str| forwarded.push(text.to_string());
            let mut forwarder = StreamForwarder::new(&mut cb, Duration::from_secs(60), 10);
            for i in 1..=5_000 {
                forwarder.push(&format!("line-{i}"));
            }
            forwarder.flush();
        }
        assert_eq!(forwarded.len(), 11);
        assert_eq!(forwarded.first().map(String::as_str), Some("line-1"));
        assert_eq!(forwarded.last().map(String::as_str), Some("line-5000"));
    }
}
