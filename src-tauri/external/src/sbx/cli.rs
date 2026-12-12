//! Discovery of the native `sbx` executable and the generic command runner.

use std::collections::VecDeque;
use std::fmt;
use std::io::{BufRead, BufReader, Read, Write};
use std::path::PathBuf;
use std::process::{Command, ExitStatus, Output, Stdio};
use std::sync::mpsc::{self, Receiver, RecvTimeoutError};
use std::time::{Duration, Instant};

pub const SBX_COMMAND: &str = "sbx";

/// How long a read may run before its process is stopped.
///
/// Reads are queries against the daemon on this machine, so a healthy one
/// answers in milliseconds. The cap is generous enough for the slowest
/// legitimate read — a cold daemon start plus a full `sbx diagnose` batch —
/// and short enough that a wedged CLI is reported while the user is still at
/// the window. Commands that can legitimately run for minutes (`sbx login`,
/// `sbx run`, `sbx env create`) are writes and deliberately do not use it:
/// stopping them can leave half-applied state.
pub const READ_DEADLINE: Duration = Duration::from_secs(45);

/// How often a waiting call re-checks whether the child exited. Reads normally
/// finish immediately, so this only bounds the delay in noticing the deadline.
const DEADLINE_POLL: Duration = Duration::from_millis(20);

/// How long a finished process's pipes may stay open. A killed child closes its
/// own ends at once, but a surviving grandchild can inherit them, and waiting on
/// that is exactly the hang the deadline exists to end.
const PIPE_GRACE: Duration = Duration::from_secs(2);

/// A provider-supplied kit controls the build output, so every launch line is
/// untrusted and potentially endless. These budgets keep the pipe reader, the
/// progress channel, and the webview console bounded regardless of what the
/// CLI prints.
const MAX_LINE_BYTES: usize = 8 * 1024;
const MAX_STREAMED_BYTES: usize = 256 * 1024;
const MAX_STREAMED_LINES: usize = 2_000;
const MAX_CAPTURED_BYTES: usize = 64 * 1024;
const MAX_STDERR_BYTES: usize = 32 * 1024;

/// Sent once through the line callback when the total budget is reached. The
/// frontend shows it as a normal console line so a truncated log is visible.
const OUTPUT_TRUNCATED: &str = "… [output truncated]";
const LINE_TRUNCATED: &str = " … [line truncated] … ";
const CAPTURE_TRUNCATED: &str = "… [earlier output truncated]\n";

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
    /// The process outlived its deadline and was killed.
    Timeout {
        after: Duration,
    },
    /// The process exited but left an output pipe open.
    PipeStalled,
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
            Self::Timeout { after } => write!(
                f,
                "{SBX_COMMAND} did not answer within {after:?} and was stopped"
            ),
            Self::PipeStalled => write!(f, "{SBX_COMMAND} exited but left its output pipe open"),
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
            Self::NotFound(_) | Self::MissingPipe | Self::Timeout { .. } | Self::PipeStalled => {
                None
            }
        }
    }
}

/// Run `sbx` with args, capturing stdout and stderr separately.
///
/// A nonzero exit is returned in [`Captured::status`]; only process-level
/// failures become [`Error`].
pub fn capture(args: &[&str]) -> Result<Captured, Error> {
    output(args).map(Captured::from)
}

/// JSON consumers need the original bytes so invalid UTF-8 is not silently replaced.
pub fn output(args: &[&str]) -> Result<Output, Error> {
    command(args)?.output().map_err(Error::Spawn)
}

/// Run `sbx` with args, capturing both streams, and stop it at `deadline`.
///
/// A reader that gives up cannot cancel its invoke, so a read that never
/// answers would keep its daemon connection and a blocking worker busy for the
/// rest of the session. Only the process runner can end that, which is why the
/// deadline lives here rather than in a caller that merely stops waiting.
pub fn capture_within(args: &[&str], deadline: Duration) -> Result<Captured, Error> {
    output_within(args, deadline).map(Captured::from)
}

/// [`output`] with the same process deadline as [`capture_within`].
pub fn output_within(args: &[&str], deadline: Duration) -> Result<Output, Error> {
    let mut child = command(args)?
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(Error::Spawn)?;
    // Both streams are drained concurrently: a child that writes more than one
    // pipe buffer would otherwise block before it could exit.
    let stdout = drain(child.stdout.take().ok_or(Error::MissingPipe)?);
    let stderr = drain(child.stderr.take().ok_or(Error::MissingPipe)?);
    let started = Instant::now();
    let status = loop {
        if let Some(status) = child.try_wait().map_err(Error::Wait)? {
            break status;
        }
        if started.elapsed() >= deadline {
            let _ = child.kill();
            // Reap it, or a killed child stays a zombie for the session.
            let _ = child.wait();
            return Err(Error::Timeout { after: deadline });
        }
        std::thread::sleep(DEADLINE_POLL);
    };
    Ok(Output {
        status,
        stdout: collect(stdout)?,
        stderr: collect(stderr)?,
    })
}

/// Read one pipe on its own thread so the caller can keep polling the child.
fn drain(mut stream: impl Read + Send + 'static) -> Receiver<std::io::Result<Vec<u8>>> {
    let (sender, receiver) = mpsc::channel();
    std::thread::spawn(move || {
        let mut buffer = Vec::new();
        let result = stream.read_to_end(&mut buffer).map(|_| buffer);
        let _ = sender.send(result);
    });
    receiver
}

fn collect(receiver: Receiver<std::io::Result<Vec<u8>>>) -> Result<Vec<u8>, Error> {
    let stream_error = |source| Error::StreamRead {
        source,
        stderr: String::new(),
    };
    match receiver.recv_timeout(PIPE_GRACE) {
        Ok(result) => result.map_err(stream_error),
        Err(RecvTimeoutError::Timeout) => Err(Error::PipeStalled),
        // The reader only disappears if its thread panicked.
        Err(RecvTimeoutError::Disconnected) => Err(stream_error(std::io::Error::other(
            "the output reader stopped",
        ))),
    }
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

/// One line, keeping its first and last [`MAX_LINE_BYTES`] halves. A line is
/// assembled from pipe chunks rather than read whole, so a single line cannot
/// allocate without bound before it is capped.
#[derive(Default)]
struct BoundedLine {
    head: Vec<u8>,
    tail: VecDeque<u8>,
    truncated: bool,
}

impl BoundedLine {
    fn push(&mut self, bytes: &[u8]) {
        let half = MAX_LINE_BYTES / 2;
        let mut rest = bytes;
        if self.head.len() < half {
            let take = (half - self.head.len()).min(rest.len());
            self.head.extend_from_slice(&rest[..take]);
            rest = &rest[take..];
        }
        if !rest.is_empty() {
            self.tail.extend(rest.iter().copied());
            if self.tail.len() > half {
                // Only dropping a byte from the middle counts as truncation; a
                // line that merely spills into `tail` is still complete.
                self.tail.drain(..self.tail.len() - half);
                self.truncated = true;
            }
        }
    }

    fn finish(&mut self) -> String {
        let mut text = String::from_utf8_lossy(&self.head).into_owned();
        if self.truncated {
            text.push_str(LINE_TRUNCATED);
        }
        let tail: Vec<u8> = self.tail.iter().copied().collect();
        text.push_str(&String::from_utf8_lossy(&tail));
        // `BufRead::lines` strips CRLF; preserve that for the console.
        if text.ends_with('\r') {
            text.pop();
        }
        self.head.clear();
        self.tail.clear();
        self.truncated = false;
        text
    }
}

/// Read a stream line by line without letting one line allocate without bound.
fn for_each_line(mut reader: impl BufRead, mut on_line: impl FnMut(String)) -> std::io::Result<()> {
    let mut line = BoundedLine::default();
    let mut pending = false;
    loop {
        let buffer = reader.fill_buf()?;
        if buffer.is_empty() {
            if pending {
                on_line(line.finish());
            }
            return Ok(());
        }
        let mut consumed = 0;
        while consumed < buffer.len() {
            let rest = &buffer[consumed..];
            if let Some(end) = rest.iter().position(|&byte| byte == b'\n') {
                line.push(&rest[..end]);
                on_line(line.finish());
                pending = false;
                consumed += end + 1;
            } else {
                line.push(rest);
                pending = true;
                consumed = buffer.len();
            }
        }
        reader.consume(consumed);
    }
}

/// Drain a stream into a bounded tail for a diagnostic message. The whole
/// stream is still read so the child never blocks on a full pipe.
fn read_tail(mut reader: impl Read, limit: usize) -> String {
    let mut tail = VecDeque::with_capacity(limit);
    let mut chunk = [0_u8; 8 * 1024];
    let mut truncated = false;
    loop {
        match reader.read(&mut chunk) {
            Ok(0) | Err(_) => break,
            Ok(read) => push_tail(&mut tail, &mut truncated, &chunk[..read], limit),
        }
    }
    let bytes: Vec<u8> = tail.iter().copied().collect();
    let mut text = String::from_utf8_lossy(&bytes).into_owned();
    if truncated {
        text.insert_str(0, CAPTURE_TRUNCATED);
    }
    text
}

/// Append bytes to a bounded tail, dropping the oldest bytes past `limit`.
fn push_tail(tail: &mut VecDeque<u8>, truncated: &mut bool, bytes: &[u8], limit: usize) {
    tail.extend(bytes.iter().copied());
    if tail.len() > limit {
        tail.drain(..tail.len() - limit);
        *truncated = true;
    }
}

/// Read stdout, forwarding at most [`MAX_STREAMED_LINES`] lines and
/// [`MAX_STREAMED_BYTES`] bytes before one truncation marker. The returned
/// text is a bounded tail so a failure message built from it stays small.
fn read_stream(reader: impl BufRead, line: &mut dyn FnMut(&str)) -> Result<String, Error> {
    let mut forwarded_lines = 0_usize;
    let mut forwarded_bytes = 0_usize;
    let mut truncation_sent = false;
    let mut captured = VecDeque::with_capacity(MAX_CAPTURED_BYTES);
    let mut captured_truncated = false;
    for_each_line(reader, |text| {
        push_tail(
            &mut captured,
            &mut captured_truncated,
            text.as_bytes(),
            MAX_CAPTURED_BYTES,
        );
        push_tail(
            &mut captured,
            &mut captured_truncated,
            b"\n",
            MAX_CAPTURED_BYTES,
        );
        if truncation_sent {
            return;
        }
        let next = forwarded_bytes + text.len() + 1;
        if forwarded_lines < MAX_STREAMED_LINES && next <= MAX_STREAMED_BYTES {
            line(&text);
            forwarded_lines += 1;
            forwarded_bytes = next;
        } else {
            truncation_sent = true;
            line(OUTPUT_TRUNCATED);
        }
    })
    .map_err(|source| Error::StreamRead {
        source,
        stderr: String::new(),
    })?;
    let bytes: Vec<u8> = captured.iter().copied().collect();
    let mut stdout = String::from_utf8_lossy(&bytes).into_owned();
    if captured_truncated {
        stdout.insert_str(0, CAPTURE_TRUNCATED);
    }
    Ok(stdout)
}

/// Run `sbx` with args, streaming each stdout line as it is printed to a
/// callback, and returning a bounded capture of the output. Lines arrive in
/// near-real time; `sbx env create` writes progress while it pulls images and
/// provisions containers, so this drives UI progress displays.
/// stderr is not streamed: it is drained on a thread so a chatty subprocess
/// cannot fill its pipe and block.
pub fn capture_lines(args: &[&str], line: &mut dyn FnMut(&str)) -> Result<Captured, Error> {
    let mut child = command(args)?
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(Error::Spawn)?;
    let stderr_thread = child
        .stderr
        .take()
        .map(|handle| std::thread::spawn(move || read_tail(handle, MAX_STDERR_BYTES)));
    let stdout = child.stdout.take().ok_or(Error::MissingPipe)?;
    let stdout_result = read_stream(BufReader::new(stdout), line);
    // When reading failed the stderr thread may still be draining; join it
    // before returning so no diagnostics are lost.
    let stderr = stderr_thread
        .and_then(|thread| thread.join().ok())
        .unwrap_or_default();
    let status = child.wait();
    match stdout_result {
        Ok(stdout) => {
            let status = status.map_err(|source| Error::StreamWait {
                source,
                stderr: stderr.clone(),
            })?;
            Ok(Captured {
                status,
                stdout,
                stderr,
            })
        }
        Err(Error::StreamRead { source, .. }) => Err(Error::StreamRead { source, stderr }),
        Err(other) => Err(other),
    }
}

#[cfg(test)]
mod tests {
    use super::first_executable;
    use std::path::PathBuf;

    #[test]
    fn only_executable_candidates_are_selected() {
        let candidates = vec![PathBuf::from("/definitely/not/here/sbx")];
        assert_eq!(first_executable(&candidates), None);
    }
}
