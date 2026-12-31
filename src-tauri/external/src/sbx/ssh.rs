use super::{cli::HideConsole, terminal::shell_quote};
use std::fs::File;
use std::io::Read;
use std::path::Path;
use std::process::{Child, Command, ExitStatus, Stdio};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, Mutex, mpsc};
use std::time::{Duration, Instant};

// Interactive input must never trigger the local OpenSSH escape command line.
pub(super) const OPTIONS: &[&str] = &[
    "-e",
    "none",
    "-o",
    "BatchMode=yes",
    "-o",
    "ConnectTimeout=10",
    "-o",
    "ServerAliveInterval=15",
    "-o",
    "ServerAliveCountMax=2",
    "-o",
    "ClearAllForwardings=yes",
];

pub(super) fn executable() -> Result<std::path::PathBuf, String> {
    which::which(if cfg!(windows) { "ssh.exe" } else { "ssh" })
        .map_err(|_| "Install the OpenSSH client to use Sandy Desktop.".to_owned())
}

const READ_TIMEOUT: Duration = Duration::from_secs(20);
const TRANSFER_TIMEOUT: Duration = Duration::from_secs(600);
const STDOUT_LIMIT: u64 = 8 * 1024 * 1024 + 1;
const DIAGNOSTIC_LIMIT: u64 = 8 * 1024;
// Let commands that exceed the retained prefix finish cleanly so failures can report stderr, while still bounding runaway output.
const DRAIN_ALLOWANCE: u64 = 64 * 1024;
const PIPE_GRACE: Duration = Duration::from_millis(200);
const STDOUT_DRAIN_GRACE: Duration = Duration::from_secs(2);

struct Limits {
    timeout: Duration,
    stdout: u64,
    stderr: u64,
}

struct Capture {
    bytes: Vec<u8>,
    limit: u64,
    truncated: bool,
    error: Option<String>,
}

impl Capture {
    fn empty(limit: u64) -> Self {
        Self {
            bytes: Vec::new(),
            limit,
            truncated: false,
            error: None,
        }
    }

    fn push(&mut self, chunk: &[u8]) {
        let limit = usize::try_from(self.limit).unwrap_or(usize::MAX);
        let remaining = limit.saturating_sub(self.bytes.len());
        if chunk.len() <= remaining {
            self.bytes.extend_from_slice(chunk);
        } else {
            self.bytes.extend_from_slice(&chunk[..remaining]);
            self.truncated = true;
        }
    }

    fn detail(&self, what: &str) -> Option<String> {
        let raw = String::from_utf8_lossy(&self.bytes);
        let trimmed = raw.trim_matches(|c: char| c.is_whitespace() || c == '\0');
        let max = usize::try_from(self.limit).unwrap_or(usize::MAX);
        let (text, cut) = if trimmed.len() > max {
            let mut end = max;
            while end > 0 && !trimmed.is_char_boundary(end) {
                end -= 1;
            }
            (&trimmed[..end], true)
        } else {
            (trimmed, self.truncated)
        };
        if !text.is_empty() {
            return Some(if cut {
                format!("{text}…")
            } else {
                text.to_owned()
            });
        }
        self.error
            .as_ref()
            .map(|error| format!("could not read SSH {what}: {error}"))
    }
}

struct PipeDrain {
    state: Arc<Mutex<Capture>>,
    bytes_seen: Arc<AtomicU64>,
    done: mpsc::Receiver<()>,
}

impl PipeDrain {
    fn spawn<R: Read + Send + 'static>(mut pipe: R, limit: u64, max_bytes: u64) -> Self {
        let state = Arc::new(Mutex::new(Capture::empty(limit)));
        let bytes_seen = Arc::new(AtomicU64::new(0));
        let (done_tx, done_rx) = mpsc::channel();
        let state_bg = Arc::clone(&state);
        let bytes_seen_bg = Arc::clone(&bytes_seen);
        std::thread::spawn(move || {
            let mut buf = [0u8; 8192];
            let mut total: u64 = 0;
            loop {
                match pipe.read(&mut buf) {
                    Ok(0) => break,
                    Ok(n) => {
                        total = total.saturating_add(u64::try_from(n).unwrap_or(u64::MAX));
                        if let Ok(mut guard) = state_bg.lock() {
                            guard.push(&buf[..n]);
                        }
                        bytes_seen_bg.store(total, Ordering::Release);
                        if total > max_bytes {
                            break;
                        }
                    }
                    Err(error) if error.kind() == std::io::ErrorKind::Interrupted => continue,
                    Err(error) => {
                        if let Ok(mut guard) = state_bg.lock() {
                            guard.error = Some(error.to_string());
                        }
                        break;
                    }
                }
            }
            let _ = done_tx.send(());
        });
        Self {
            state,
            bytes_seen,
            done: done_rx,
        }
    }

    fn bytes_seen(&self) -> u64 {
        self.bytes_seen.load(Ordering::Acquire)
    }

    fn finish(self, grace: Duration) -> (Capture, bool) {
        let completed = self.done.recv_timeout(grace).is_ok();
        let capture = self
            .state
            .lock()
            .map(|mut guard| {
                let limit = guard.limit;
                std::mem::replace(&mut *guard, Capture::empty(limit))
            })
            .unwrap_or_else(|_| Capture::empty(0));
        (capture, completed)
    }
}

fn stop(child: &mut Child) {
    let _ = child.kill();
    let _ = child.wait();
}

// SSH stdout carries NUL-delimited listings and binary file payloads, so never surface stdout as a failure diagnostic.
fn failure_message(status: &ExitStatus, stderr: &Capture) -> String {
    let label = status
        .code()
        .map_or_else(|| status.to_string(), |code| format!("exit code {code}"));
    let detail = match (stderr.detail("error output"), status.code()) {
        (Some(detail), _) => detail,
        (None, Some(255)) => "OpenSSH could not connect to the sandbox or the connection closed abnormally. Check that the sandbox is running and SSH access is set up (run `sbx setup ssh`), then retry.".to_owned(),
        (None, _) => "no error output from SSH.".to_owned(),
    };
    format!("SSH failed ({label}): {detail}")
}

fn stderr_suffix(prefix: String, stderr: &Capture) -> String {
    match stderr.detail("error output") {
        Some(detail) => format!("{prefix}: {detail}"),
        None => format!("{prefix}."),
    }
}

fn timeout_message(timeout: Duration, stderr: &Capture) -> String {
    let s = timeout.as_secs();
    let unit = if s == 1 { "second" } else { "seconds" };
    stderr_suffix(format!("SSH timed out after {s} {unit}"), stderr)
}

fn excessive_stderr_message(stderr: &Capture) -> String {
    stderr_suffix("SSH produced too much error output".into(), stderr)
}

fn run(
    host: &str,
    script: &str,
    input: Option<File>,
    output: Option<File>,
) -> Result<Vec<u8>, String> {
    let timeout = if input.is_some() || output.is_some() {
        TRANSFER_TIMEOUT
    } else {
        READ_TIMEOUT
    };
    let limits = Limits {
        timeout,
        stdout: STDOUT_LIMIT,
        stderr: DIAGNOSTIC_LIMIT,
    };
    run_with(&executable()?, host, script, input, output, &limits)
}

fn run_with(
    program: &Path,
    host: &str,
    script: &str,
    input: Option<File>,
    output: Option<File>,
    limits: &Limits,
) -> Result<Vec<u8>, String> {
    // Capture stdout/stderr via bounded pipes rather than anonymous delete-on-close temp files: Windows temp files use share_mode(0) and FILE_FLAG_DELETE_ON_CLOSE, which breaks OpenSSH/ProxyCommand stdio handling.
    let has_output_file = output.is_some();
    let mut command = Command::new(program);
    command
        .args(OPTIONS)
        .args(["-T", "--", host, script])
        .hide_console()
        .stdin(input.map_or_else(Stdio::null, Stdio::from))
        .stdout(output.map_or_else(Stdio::piped, Stdio::from))
        .stderr(Stdio::piped());

    let mut child = {
        let mut attempts = 0;
        loop {
            match command.spawn() {
                Ok(child) => break child,
                // A concurrent process can briefly hold the executable open for writing (ETXTBSY), especially with freshly written test fixtures.
                Err(error)
                    if error.kind() == std::io::ErrorKind::ExecutableFileBusy && attempts < 4 =>
                {
                    attempts += 1;
                    std::thread::sleep(Duration::from_millis(10));
                }
                Err(error) => return Err(format!("Could not start SSH: {error}")),
            }
        }
    };
    let stdout_spool = limits.stdout.saturating_add(DRAIN_ALLOWANCE);
    let stderr_spool = limits.stderr.saturating_add(DRAIN_ALLOWANCE);
    let Some(stderr_pipe) = child.stderr.take() else {
        stop(&mut child);
        return Err("Could not capture SSH error output.".into());
    };
    let stdout_drain = if has_output_file {
        None
    } else {
        let Some(stdout_pipe) = child.stdout.take() else {
            stop(&mut child);
            return Err("Could not capture SSH output.".into());
        };
        Some(PipeDrain::spawn(stdout_pipe, limits.stdout, stdout_spool))
    };
    let stderr_drain = PipeDrain::spawn(stderr_pipe, limits.stderr, stderr_spool);

    let deadline = Instant::now() + limits.timeout;
    let status = loop {
        match child.try_wait() {
            Ok(Some(status)) => break status,
            Ok(None) => {
                if stderr_drain.bytes_seen() > stderr_spool {
                    stop(&mut child);
                    let (stderr, _) = stderr_drain.finish(PIPE_GRACE);
                    return Err(excessive_stderr_message(&stderr));
                }
                if stdout_drain
                    .as_ref()
                    .is_some_and(|drain| drain.bytes_seen() > stdout_spool)
                {
                    stop(&mut child);
                    return Err("SSH response too large. Try a smaller folder.".into());
                }
                if Instant::now() >= deadline {
                    // Close the race where the child exited between the wait and the timeout check.
                    if let Ok(Some(status)) = child.try_wait() {
                        break status;
                    }
                    stop(&mut child);
                    let (stderr, _) = stderr_drain.finish(PIPE_GRACE);
                    return Err(timeout_message(limits.timeout, &stderr));
                }
                std::thread::sleep(Duration::from_millis(15));
            }
            Err(error) => {
                stop(&mut child);
                return Err(format!(
                    "SSH failed: could not monitor SSH process: {error}"
                ));
            }
        }
    };

    // Closing a runaway pipe can terminate the child via SIGPIPE/EPIPE before the next poll; surface the size limit rather than a broken-pipe exit status.
    if stderr_drain.bytes_seen() > stderr_spool {
        let (stderr, _) = stderr_drain.finish(PIPE_GRACE);
        return Err(excessive_stderr_message(&stderr));
    }
    if stdout_drain
        .as_ref()
        .is_some_and(|drain| drain.bytes_seen() > stdout_spool)
    {
        return Err("SSH response too large. Try a smaller folder.".into());
    }
    if !status.success() {
        let (stderr, _) = stderr_drain.finish(PIPE_GRACE);
        return Err(failure_message(&status, &stderr));
    }
    match stdout_drain {
        Some(drain) => {
            let (capture, completed) = drain.finish(STDOUT_DRAIN_GRACE);
            if let Some(error) = &capture.error {
                return Err(format!("Could not read SSH output: {error}"));
            }
            if capture.truncated {
                return Err("SSH response too large. Try a smaller folder.".into());
            }
            if !completed {
                return Err(
                    "Could not read SSH output: timed out waiting for output stream to close."
                        .into(),
                );
            }
            Ok(capture.bytes)
        }
        None => Ok(Vec::new()),
    }
}

fn list_script(path: &str) -> String {
    let target = if path.is_empty() {
        "\"$HOME\"".into()
    } else {
        shell_quote(path)
    };
    // NUL is the only separator excluded from Linux file names. GNU find -printf is still required for listings; sandbox images need findutils installed.
    format!(
        r#"cd -P {target} && printf '%s\0' "$PWD" && find . -mindepth 1 -maxdepth 1 -printf '%y%f\0'"#
    )
}

pub fn list(host: &str, path: &str) -> Result<Vec<u8>, String> {
    let result = run(host, &list_script(path), None, None)?;
    if result.len() > 4 * 1024 * 1024 {
        return Err("Folder too large. Enter a smaller folder’s path.".into());
    }
    Ok(result)
}

// Non-interactive SSH shells may skip the PATH additions made by user-local agent installers.
pub(super) const AGENT_PATH: &str =
    r#"export PATH="$PATH:$HOME/.opencode/bin:$HOME/.local/bin:$HOME/.kiro/bin""#;

const AGENTS: &[&str] = &[
    "opencode",
    "claude",
    "codex",
    "copilot",
    "cursor-agent",
    "agent",
    "cursor",
    "devin",
    "docker-agent",
    "droid",
    "gemini",
    "kiro-cli",
    "kiro",
];

fn agent_probe() -> String {
    format!(
        r#"{AGENT_PATH}; for candidate in {}; do if command -v "$candidate" >/dev/null 2>&1; then printf '%s' "$candidate"; break; fi; done"#,
        AGENTS.join(" ")
    )
}

pub(super) fn detect_agent(host: &str) -> Result<&'static str, String> {
    let installed = run(host, &agent_probe(), None, None)?;
    // Never interpolate raw probe output into the interactive command.
    AGENTS
        .iter()
        .copied()
        .find(|agent| agent.as_bytes() == installed)
        .ok_or_else(|| {
            "No supported chat agent found. Install one in Terminal, then reconnect.".into()
        })
}

fn preview_script(path: &str, limit: usize) -> String {
    let file = shell_quote(path);
    format!(
        "file={file}\nif test -L \"$file\"; then echo 'Symbolic links are not previewed.' >&2; exit 1; fi\nif ! test -f \"$file\"; then echo 'File not found.' >&2; exit 1; fi\nhead -c {limit} -- \"$file\""
    )
}

pub fn preview(host: &str, path: &str, limit: usize) -> Result<Vec<u8>, String> {
    run(host, &preview_script(path, limit), None, None)
}

// GNU realpath appends a newline, so append a sentinel before command substitution can strip filename newlines, then drop both the sentinel and realpath's own trailing newline.
fn preview_in_root_script(root_dir: &str, rel_path: &str, limit: usize) -> String {
    let root = shell_quote(root_dir);
    let rel = shell_quote(rel_path);
    format!(
        r#"root={root}
rel={rel}
case "$rel" in
    ''|/*|*/|*//*) echo 'Invalid asset path.' >&2; exit 1 ;;
esac
root_real=$(realpath -e -- "$root" && printf x) || exit 1
root_real=${{root_real%x}}
root_real=${{root_real%?}}
root_real=${{root_real%/}}
cur="$root_real"
rest="$rel"
while :; do
    case "$rest" in
        */*) part="${{rest%%/*}}"; rest="${{rest#*/}}" ;;
        *) part="$rest"; rest="" ;;
    esac
    case "$part" in
        ''|.*) echo 'Invalid asset path.' >&2; exit 1 ;;
    esac
    if test -L "$cur/$part"; then
        echo 'Symbolic links are not served in HTML previews.' >&2; exit 1
    fi
    cur="$cur/$part"
    if test -z "$rest"; then break; fi
done
target=$(realpath -e -- "$cur" && printf x) || exit 1
target=${{target%x}}
target=${{target%?}}
expected="$root_real/$rel"
if test "$target" != "$expected" || ! test -f "$target"; then
    echo 'Asset not found.' >&2; exit 1
fi
head -c {limit} -- "$target""#
    )
}

pub fn preview_in_root(
    host: &str,
    root_dir: &str,
    rel_path: &str,
    limit: usize,
) -> Result<Vec<u8>, String> {
    if !root_dir.starts_with('/') || root_dir.contains('\0') || rel_path.contains('\0') {
        return Err("Invalid preview path.".into());
    }
    run(
        host,
        &preview_in_root_script(root_dir, rel_path, limit),
        None,
        None,
    )
}

pub fn download(host: &str, path: &str, output: File) -> Result<(), String> {
    let file = shell_quote(path);
    run(
        host,
        &format!("test -f {file} && cat -- {file}"),
        None,
        Some(output),
    )
    .map(drop)
}

fn upload_script(path: &str, size: u64) -> String {
    let file = shell_quote(path);
    format!(
        r#"dest={file}
cd -P "${{dest%/*}}/" || exit 1
case "$(stat -c %m .)" in
    /) ;;
    *) echo 'Choose a sandbox-local folder. Mounted folders may share files with your computer.' >&2; exit 1 ;;
esac
dest="./${{dest##*/}}"
tmp=$(mktemp -- "./.sandy-upload.XXXXXX") || exit 1
trap 'rm -f -- "$tmp"' EXIT
cat > "$tmp" && test "$(wc -c < "$tmp")" = {size} || exit 1
umask_value=$(umask)
chmod "$(printf '%o' $((0666 & ~0$umask_value)))" -- "$tmp" || exit 1
mv -nT -- "$tmp" "$dest" || exit 1
if test -e "$tmp"; then echo 'File already exists.' >&2; exit 1; fi"#
    )
}

fn save_script(path: &str, original: usize, size: usize) -> String {
    let file = shell_quote(path);
    // Both versions travel over stdin. Compare the original with the current file before committing the replacement.
    format!(
        r#"dest={file}
dir=$(mktemp -d -- "${{dest%/*}}/.sandy-save.XXXXXX") || exit 1
trap 'rm -f -- "$dir/new" "$dir/old"; rmdir -- "$dir"' EXIT
head -c {original} > "$dir/old" && cat > "$dir/new" && test "$(wc -c < "$dir/new")" = {size} || exit 1
if ! test -f "$dest" || test -L "$dest" || ! cmp -s -- "$dest" "$dir/old"; then
    echo 'File changed outside the editor. Copy your edits and reload before saving.' >&2; exit 1
fi
if ! test -w "$dest"; then
    echo 'File is read-only and cannot be saved.' >&2; exit 1
fi
chown --reference="$dest" "$dir/new" 2>/dev/null || chgrp --reference="$dest" "$dir/new" 2>/dev/null || true
chmod --reference="$dest" "$dir/new" || exit 1
mv -fT -- "$dir/new" "$dest""#
    )
}

pub fn save(
    host: &str,
    path: &str,
    original: usize,
    size: usize,
    input: File,
) -> Result<(), String> {
    run(host, &save_script(path, original, size), Some(input), None).map(drop)
}

pub fn upload(host: &str, path: &str, input: File) -> Result<(), String> {
    let size = input.metadata().map_err(|e| e.to_string())?.len();
    run(host, &upload_script(path, size), Some(input), None).map(drop)
}

fn parse_path(bytes: Vec<u8>) -> Result<String, String> {
    let raw = String::from_utf8(bytes).map_err(|_| "Remote returned a non-UTF-8 path.")?;
    let path = raw
        .strip_suffix('\0')
        .ok_or("Incomplete remote path response.")?;
    if !path.starts_with('/') || path.contains('\0') {
        return Err("Remote returned an invalid path.".into());
    }
    Ok(path.into())
}

fn create_script(dir: &str, name: &str, directory: bool) -> String {
    let dir = shell_quote(dir);
    let name = shell_quote(name);
    let action = if directory {
        r#"mkdir -- "./$name""#
    } else {
        r#"(set -C; : > "./$name")"#
    };
    format!(
        r#"dir={dir}
name={name}
cd -P -- "$dir" || exit 1
if test -e "./$name" || test -L "./$name"; then
    echo 'An item with that name already exists.' >&2; exit 1
fi
{action} || exit 1
printf '%s\0' "${{PWD%/}}/$name""#
    )
}

fn rename_script(path: &str, new_name: &str) -> String {
    let path = shell_quote(path);
    let new_name = shell_quote(new_name);
    format!(
        r#"src={path}
new_name={new_name}
parent="${{src%/*}}"
old="./${{src##*/}}"
new="./$new_name"
cd -P -- "${{parent:-/}}" || exit 1
if ! test -e "$old" || test -L "$old"; then
    echo 'Item not found.' >&2; exit 1
fi
if test -e "$new" || test -L "$new"; then
    echo 'An item with that name already exists.' >&2; exit 1
fi
mv -nT -- "$old" "$new" || exit 1
if test -e "$old" || test -L "$old"; then
    echo 'An item with that name already exists.' >&2; exit 1
fi
printf '%s\0' "${{PWD%/}}/$new_name""#
    )
}

fn delete_script(path: &str) -> String {
    let path = shell_quote(path);
    format!(
        r#"target={path}
parent="${{target%/*}}"
name="${{target##*/}}"
case "$name" in
    ''|.|..) echo 'Invalid path.' >&2; exit 1 ;;
esac
cd -P -- "${{parent:-/}}" || exit 1
item="./$name"
if test -L "$item"; then
    echo 'Symbolic links cannot be deleted from Explorer.' >&2; exit 1
fi
if test -d "$item"; then
    rm -rf -- "$item"
elif test -f "$item"; then
    rm -f -- "$item"
else
    echo 'Item not found.' >&2; exit 1
fi"#
    )
}

pub fn create_file(host: &str, dir: &str, name: &str) -> Result<String, String> {
    parse_path(run(host, &create_script(dir, name, false), None, None)?)
}

pub fn create_folder(host: &str, dir: &str, name: &str) -> Result<String, String> {
    parse_path(run(host, &create_script(dir, name, true), None, None)?)
}

pub fn rename(host: &str, path: &str, new_name: &str) -> Result<String, String> {
    parse_path(run(host, &rename_script(path, new_name), None, None)?)
}

pub fn delete(host: &str, path: &str) -> Result<(), String> {
    run(host, &delete_script(path), None, None).map(drop)
}

// GNU stat --printf emits all fields in one call, while BusyBox stat rejects --printf with exit 1 and only supports stat -c. Probe GNU support on / so the target is stat'd once. BusyBox find -printf is also rejected with exit 1, so directory counting uses portable find -exec instead; this does not affect SSH exit 255, which is OpenSSH's own transport/connection failure and is reported separately by failure_message.
fn properties_script(path: &str) -> String {
    let path = shell_quote(path);
    format!(
        r#"export LC_ALL=C
target={path}
if ! test -e "$target" || test -L "$target"; then
    echo 'Item not found.' >&2; exit 1
fi
if stat --printf='' -- / >/dev/null 2>&1; then
    stat --printf='%F\0%s\0%a\0%A\0%U\0%G\0%Y\0%W\0' -- "$target" || exit 1
else
    # BusyBox stat -c lacks reliable NUL escapes in one format string and reports a non-numeric %W (for example "W") on some builds, so read each field separately and let printf add NUL delimiters.
    kind=$(stat -c %F -- "$target") || exit 1
    size=$(stat -c %s -- "$target") || exit 1
    mode=$(stat -c %a -- "$target") || exit 1
    permissions=$(stat -c %A -- "$target") || exit 1
    owner=$(stat -c %U -- "$target") || exit 1
    group=$(stat -c %G -- "$target") || exit 1
    modified=$(stat -c %Y -- "$target") || exit 1
    created=$(stat -c %W -- "$target" 2>/dev/null) || created=0
    case "$created" in
        ''|*[!0-9]*) created=0 ;;
    esac
    printf '%s\0%s\0%s\0%s\0%s\0%s\0%s\0%s\0' "$kind" "$size" "$mode" "$permissions" "$owner" "$group" "$modified" "$created"
fi
if test -d "$target"; then
    entries=$(find "$target" -mindepth 1 -maxdepth 1 -exec sh -c 'for arg do printf x; done' sh {{}} +) || exit 1
    printf '%s\0' "${{#entries}}"
else
    printf '\0'
fi"#
    )
}

pub fn properties(host: &str, path: &str) -> Result<Vec<u8>, String> {
    run(host, &properties_script(path), None, None)
}

#[cfg(all(test, target_os = "linux"))]
#[allow(clippy::unwrap_used)]
mod tests {
    use super::*;
    use std::io::Write;
    use std::os::unix::fs::PermissionsExt;
    use std::os::unix::process::ExitStatusExt;

    fn write_exec(path: &std::path::Path, body: &str) {
        std::fs::write(path, format!("#!/bin/sh\n{body}\n")).unwrap();
        std::fs::set_permissions(path, std::fs::Permissions::from_mode(0o755)).unwrap();
    }

    fn fake_ssh(body: &str) -> (tempfile::TempDir, std::path::PathBuf) {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("ssh");
        write_exec(&path, body);
        (dir, path)
    }

    fn test_limits() -> Limits {
        Limits {
            timeout: Duration::from_secs(2),
            stdout: 1024,
            stderr: 1024,
        }
    }

    fn exec_sh(script: String) -> std::process::Output {
        Command::new("sh").arg("-c").arg(script).output().unwrap()
    }

    #[test]
    fn passes_host_script_and_uses_pipes_for_captured_streams() {
        let (_dir, ssh) = fake_ssh(r#"printf '%s\0' "$@""#);
        let script = "target='a b'\nprintf '%s' \"$target\"";
        let output = run_with(&ssh, "demo.sbx", script, None, None, &test_limits()).unwrap();
        let mut records = output.split(|&b| b == 0).collect::<Vec<_>>();
        assert_eq!(records.pop(), Some(b"".as_slice()));
        let mut expected: Vec<&[u8]> = OPTIONS.iter().map(|arg| arg.as_bytes()).collect();
        expected.extend([b"-T".as_slice(), b"--", b"demo.sbx", script.as_bytes()]);
        assert_eq!(records, expected);

        let (_dir, ssh) =
            fake_ssh("test -p /dev/stdout && test -p /dev/stderr && printf '/work\\0dsrc\\0'");
        assert_eq!(
            run_with(&ssh, "demo.sbx", "true", None, None, &test_limits()).unwrap(),
            b"/work\0dsrc\0"
        );
    }

    #[test]
    fn failure_diagnostics_ignore_stdout_and_truncate_stderr() {
        let (_dir, ssh) =
            fake_ssh("printf '/home/agent/workspace\\0dsrc\\0fREADME.md\\0'; exit 255");
        let err = run_with(&ssh, "demo.sbx", "true", None, None, &test_limits()).unwrap_err();
        assert!(err.starts_with("SSH failed (exit code 255): "), "{err}");
        assert!(err.contains("sbx setup ssh"), "{err}");
        assert!(!err.contains("/home/agent/workspace"), "{err}");

        let (_dir, ssh) = fake_ssh("printf 'partial stdout'; exit 1");
        assert_eq!(
            run_with(&ssh, "demo.sbx", "true", None, None, &test_limits()).unwrap_err(),
            "SSH failed (exit code 1): no error output from SSH."
        );

        let (_dir, ssh) = fake_ssh("printf 'Permission denied' >&2; exit 255");
        assert_eq!(
            run_with(&ssh, "demo.sbx", "true", None, None, &test_limits()).unwrap_err(),
            "SSH failed (exit code 255): Permission denied"
        );

        let (_dir, ssh) = fake_ssh("printf '0123456789abcdef' >&2; exit 7");
        let limits = Limits {
            stderr: 8,
            ..test_limits()
        };
        assert_eq!(
            run_with(&ssh, "demo.sbx", "true", None, None, &limits).unwrap_err(),
            "SSH failed (exit code 7): 01234567…"
        );

        let msg = failure_message(
            &ExitStatus::from_raw(1 << 8),
            &Capture {
                bytes: Vec::new(),
                limit: DIAGNOSTIC_LIMIT,
                truncated: false,
                error: Some("simulated read failure".into()),
            },
        );
        assert!(msg.contains("could not read SSH error output: simulated read failure"));
    }

    #[test]
    fn runaway_streams_timeout_and_concurrent_pipe_draining() {
        let (_dir, ssh) = fake_ssh("head -c 131072 /dev/zero | tr '\\000' x >&2\nexec sleep 10");
        let limits = Limits {
            timeout: Duration::from_secs(5),
            stderr: 8,
            ..test_limits()
        };
        let started = Instant::now();
        let err = run_with(&ssh, "demo.sbx", "true", None, None, &limits).unwrap_err();
        assert!(err.starts_with("SSH produced too much error output: xxxxxxxx…"));
        assert!(started.elapsed() < Duration::from_secs(5));

        // Fast runaway streams can exit from SIGPIPE before the next poll interval.
        let (_dir, ssh) = fake_ssh("head -c 262144 /dev/zero | tr '\\000' x >&2");
        assert!(
            run_with(&ssh, "demo.sbx", "true", None, None, &limits)
                .unwrap_err()
                .starts_with("SSH produced too much error output: xxxxxxxx…")
        );
        let (_dir, ssh) = fake_ssh("head -c 262144 /dev/zero");
        let out_limits = Limits {
            timeout: Duration::from_secs(5),
            stdout: 16,
            ..test_limits()
        };
        assert_eq!(
            run_with(&ssh, "demo.sbx", "true", None, None, &out_limits).unwrap_err(),
            "SSH response too large. Try a smaller folder."
        );

        let (_dir, ssh) = fake_ssh("printf 'waiting for host' >&2\nexec sleep 10");
        let to_limits = Limits {
            timeout: Duration::from_secs(1),
            ..test_limits()
        };
        let err = run_with(&ssh, "demo.sbx", "true", None, None, &to_limits).unwrap_err();
        assert!(err.starts_with("SSH timed out after 1 second: waiting for host"));

        // Concurrent 160 KiB stdout+stderr drain completes without deadlocking, and failed status wins over stdout overflow within allowance.
        let chunk = "0123456789abcdef0123456789abcdef";
        let (_dir, ssh) = fake_ssh(&format!(
            "i=0; while [ $i -lt 5000 ]; do printf '{chunk}'; printf '{chunk}' >&2; i=$((i+1)); done"
        ));
        let large = Limits {
            timeout: Duration::from_secs(10),
            stdout: 160_000,
            stderr: 160_000,
        };
        assert_eq!(
            run_with(&ssh, "demo.sbx", "true", None, None, &large)
                .unwrap()
                .len(),
            160_000
        );

        let (_dir, ssh) = fake_ssh(
            "i=0; while [ $i -lt 100 ]; do printf 'o'; printf 'e' >&2; i=$((i+1)); done; exit 7",
        );
        let small = Limits {
            stdout: 32,
            stderr: 16,
            ..test_limits()
        };
        assert_eq!(
            run_with(&ssh, "demo.sbx", "true", None, None, &small).unwrap_err(),
            "SSH failed (exit code 7): eeeeeeeeeeeeeeee…"
        );

        let (_dir, ssh) = fake_ssh("printf '%s' '0123456789abcdef0123456789'");
        let dir = tempfile::tempdir().unwrap();
        let dl = dir.path().join("download");
        assert!(
            run_with(
                &ssh,
                "demo.sbx",
                "true",
                None,
                Some(File::create(&dl).unwrap()),
                &Limits {
                    stdout: 4,
                    ..test_limits()
                },
            )
            .unwrap()
            .is_empty()
        );
        assert_eq!(std::fs::read(&dl).unwrap(), b"0123456789abcdef0123456789");
    }

    #[test]
    fn agent_probe_save_upload_and_listing_scripts() {
        let dir = tempfile::tempdir().unwrap();
        let home = dir.path();
        std::fs::create_dir_all(home.join(".opencode/bin")).unwrap();
        let probe = || {
            Command::new("/bin/sh")
                .env("PATH", home)
                .env("HOME", home)
                .arg("-c")
                .arg(agent_probe())
                .output()
                .unwrap()
                .stdout
        };
        assert!(probe().is_empty());
        std::os::unix::fs::symlink("/bin/true", home.join("codex")).unwrap();
        assert_eq!(probe(), b"codex");
        std::os::unix::fs::symlink("/bin/true", home.join(".opencode/bin/opencode")).unwrap();
        assert_eq!(probe(), b"opencode");

        let edit = home.join("edit.txt");
        std::fs::write(&edit, "original").unwrap();
        let run_save = || {
            let mut child = Command::new("sh")
                .arg("-c")
                .arg(save_script(edit.to_str().unwrap(), 8, 3))
                .stdin(Stdio::piped())
                .stderr(Stdio::null())
                .spawn()
                .unwrap();
            child
                .stdin
                .take()
                .unwrap()
                .write_all(b"originalnew")
                .unwrap();
            child.wait().unwrap().success()
        };
        assert!(run_save());
        assert_eq!(std::fs::read(&edit).unwrap(), b"new");
        std::fs::write(&edit, "external").unwrap();
        assert!(!run_save());
        assert_eq!(std::fs::read(&edit).unwrap(), b"external");

        let sub = home.join("up");
        std::fs::create_dir(&sub).unwrap();
        let hostile = sub.join("a' $(echo x);\nfile");
        let run_upload = |bytes: &[u8]| {
            let mut child = Command::new("sh")
                .arg("-c")
                .arg(upload_script(hostile.to_str().unwrap(), 3))
                .stdin(Stdio::piped())
                .stderr(Stdio::null())
                .spawn()
                .unwrap();
            child.stdin.take().unwrap().write_all(bytes).unwrap();
            child.wait().unwrap().success()
        };
        assert!(!run_upload(b"ab"));
        assert!(!hostile.exists());
        assert!(run_upload(b"a\0\xff"));
        assert!(!run_upload(b"new"));
        assert_eq!(std::fs::read(&hostile).unwrap(), b"a\0\xff");
        let listing = exec_sh(list_script(sub.to_str().unwrap()));
        assert!(listing.stdout.ends_with(b"\0fa' $(echo x);\nfile\0"));
    }

    #[test]
    fn create_rename_and_delete_scripts_handle_hostile_names_and_symlinks() {
        let dir = tempfile::tempdir().unwrap();
        let root = std::fs::canonicalize(dir.path()).unwrap();
        let root_str = root.to_str().unwrap();

        let file_path =
            parse_path(exec_sh(create_script(root_str, "-draft '1'.md", false)).stdout).unwrap();
        assert_eq!(file_path, format!("{root_str}/-draft '1'.md"));
        assert!(
            !exec_sh(create_script(root_str, "-draft '1'.md", false))
                .status
                .success()
        );

        let folder_path =
            parse_path(exec_sh(create_script(root_str, "sub dir", true)).stdout).unwrap();
        assert!(
            !exec_sh(create_script(root_str, "sub dir", true))
                .status
                .success()
        );
        assert!(
            exec_sh(create_script(&folder_path, "inside.txt", false))
                .status
                .success()
        );

        let new_file =
            parse_path(exec_sh(rename_script(&file_path, "renamed\n'file'.md")).stdout).unwrap();
        assert!(
            !exec_sh(rename_script(&new_file, "sub dir"))
                .status
                .success()
        );
        let new_folder =
            parse_path(exec_sh(rename_script(&folder_path, "-renamed dir")).stdout).unwrap();
        assert!(root.join("-renamed dir/inside.txt").is_file());

        let link = root.join("sym");
        std::os::unix::fs::symlink(&new_file, &link).unwrap();
        assert!(
            !exec_sh(rename_script(link.to_str().unwrap(), "other"))
                .status
                .success()
        );
        assert!(
            !exec_sh(delete_script(link.to_str().unwrap()))
                .status
                .success()
        );
        assert!(link.symlink_metadata().unwrap().file_type().is_symlink());

        assert!(exec_sh(delete_script(&new_file)).status.success());
        assert!(exec_sh(delete_script(&new_folder)).status.success());
        assert!(!exec_sh(delete_script(&new_file)).status.success());
    }

    #[test]
    fn properties_script_supports_gnu_probe_and_busybox_fallback() {
        let dir = tempfile::tempdir().unwrap();
        let root = dir.path();
        let file = root.join("note '1'\n.txt");
        let folder = root.join("-sub '2'\n dir");
        let empty = root.join("-empty dir");
        std::fs::create_dir_all(&folder).unwrap();
        std::fs::create_dir(&empty).unwrap();
        std::fs::write(&file, "hello").unwrap();
        std::fs::write(folder.join("a 'one'"), "1").unwrap();
        std::fs::write(folder.join("-b\nc"), "2").unwrap();
        for (p, m) in [(&file, 0o640), (&folder, 0o750), (&empty, 0o750)] {
            std::fs::set_permissions(p, std::fs::Permissions::from_mode(m)).unwrap();
        }
        let parse = |out: std::process::Output| -> Vec<String> {
            assert!(
                out.status.success(),
                "{}",
                String::from_utf8_lossy(&out.stderr)
            );
            std::str::from_utf8(&out.stdout)
                .unwrap()
                .strip_suffix('\0')
                .unwrap()
                .split('\0')
                .map(str::to_owned)
                .collect()
        };

        // GNU path: probe on / and stat target once.
        let gnu_bin = root.join("gnu-bin");
        std::fs::create_dir(&gnu_bin).unwrap();
        let log = root.join("stat.log");
        let real_stat = which::which("stat").unwrap();
        write_exec(
            &gnu_bin.join("stat"),
            &format!(
                "printf '%s\\0' \"$*\" >> \"$LOG\"\nexec {} \"$@\"",
                shell_quote(real_stat.to_str().unwrap())
            ),
        );
        let orig_path = std::env::var_os("PATH").unwrap_or_default();
        let gnu_out = Command::new("sh")
            .arg("-c")
            .arg(properties_script(file.to_str().unwrap()))
            .env(
                "PATH",
                format!("{}:{}", gnu_bin.display(), orig_path.to_string_lossy()),
            )
            .env("LOG", &log)
            .output()
            .unwrap();
        let f = parse(gnu_out);
        assert_eq!(
            (
                f.len(),
                f[0].as_str(),
                f[1].as_str(),
                f[2].as_str(),
                f[3].as_str(),
                f[8].as_str()
            ),
            (9, "regular file", "5", "640", "-rw-r-----", "")
        );
        let log_text = String::from_utf8(std::fs::read(&log).unwrap()).unwrap();
        assert_eq!(log_text.matches(file.to_str().unwrap()).count(), 1);
        assert_eq!(
            parse(exec_sh(properties_script(folder.to_str().unwrap())))[8],
            "2"
        );
        assert_eq!(
            parse(exec_sh(properties_script(empty.to_str().unwrap())))[8],
            "0"
        );

        // BusyBox fallback: reject stat --printf and find -printf, return literal "W" for %W.
        let bb_bin = root.join("bb-bin");
        std::fs::create_dir(&bb_bin).unwrap();
        let real_find = which::which("find").unwrap();
        write_exec(
            &bb_bin.join("stat"),
            &format!(
                "for a in \"$@\"; do case \"$a\" in --printf*) exit 1 ;; esac; done\n\
                 if [ \"$1\" = \"-c\" ] && [ \"$2\" = \"%W\" ]; then printf 'W\\n'; exit 0; fi\n\
                 exec {} \"$@\"",
                shell_quote(real_stat.to_str().unwrap())
            ),
        );
        write_exec(
            &bb_bin.join("find"),
            &format!(
                "for a in \"$@\"; do [ \"$a\" = \"-printf\" ] && exit 1; done\nexec {} \"$@\"",
                shell_quote(real_find.to_str().unwrap())
            ),
        );
        let bb_path = format!("{}:{}", bb_bin.display(), orig_path.to_string_lossy());
        let run_bb = |p: &std::path::Path| {
            Command::new("sh")
                .arg("-c")
                .arg(properties_script(p.to_str().unwrap()))
                .env("PATH", &bb_path)
                .output()
                .unwrap()
        };
        let bf = parse(run_bb(&file));
        assert_eq!(
            (
                bf[0].as_str(),
                bf[1].as_str(),
                bf[7].as_str(),
                bf[8].as_str()
            ),
            ("regular file", "5", "0", "")
        );
        assert_eq!(parse(run_bb(&folder))[8], "2");
        assert_eq!(parse(run_bb(&empty))[8], "0");
        let link = root.join("link");
        std::os::unix::fs::symlink(&file, &link).unwrap();
        assert!(!run_bb(&link).status.success());
        assert!(!run_bb(&root.join("missing")).status.success());
    }

    #[test]
    fn preview_scripts_reject_symlinks_confine_root_and_preserve_newline_paths() {
        let dir = tempfile::tempdir().unwrap();
        let base = dir.path();
        let root = base.join("root");
        let newline_root = base.join("root\n");
        let outside = base.join("outside");
        std::fs::create_dir_all(root.join("assets/nested")).unwrap();
        std::fs::create_dir_all(newline_root.join("assets")).unwrap();
        std::fs::create_dir_all(&outside).unwrap();
        std::fs::write(root.join("assets/ok.txt"), b"hello").unwrap();
        std::fs::write(root.join("assets/nested/deep.txt"), b"deep").unwrap();
        std::fs::write(root.join("assets/back\\slash.txt"), b"slash").unwrap();
        std::fs::write(root.join("assets/only-decoy.txt"), b"decoy").unwrap();
        std::fs::write(root.join(".env"), b"secret").unwrap();
        std::fs::write(outside.join("secret.txt"), b"outside").unwrap();
        std::fs::write(newline_root.join("assets/ok.txt"), b"real").unwrap();
        std::fs::write(newline_root.join("assets/trailing\n"), b"nl").unwrap();
        std::fs::write(newline_root.join("assets/a'\"line\n.txt"), b"quoted").unwrap();
        std::os::unix::fs::symlink(outside.join("secret.txt"), root.join("assets/escape.txt"))
            .unwrap();
        std::os::unix::fs::symlink(&outside, root.join("assets/outdir")).unwrap();
        std::os::unix::fs::symlink(root.join("assets/ok.txt"), root.join("assets/alias.txt"))
            .unwrap();
        std::os::unix::fs::symlink(&root, base.join("root-link")).unwrap();

        let root_str = root.to_str().unwrap();
        let nl_root = newline_root.to_str().unwrap();
        assert_eq!(
            exec_sh(preview_in_root_script(root_str, "assets/ok.txt", 64)).stdout,
            b"hello"
        );
        assert_eq!(
            exec_sh(preview_in_root_script(
                root_str,
                "assets/nested/deep.txt",
                64
            ))
            .stdout,
            b"deep"
        );
        assert_eq!(
            exec_sh(preview_in_root_script(
                root_str,
                "assets/back\\slash.txt",
                64
            ))
            .stdout,
            b"slash"
        );
        assert_eq!(
            exec_sh(preview_in_root_script(
                base.join("root-link").to_str().unwrap(),
                "assets/ok.txt",
                64
            ))
            .stdout,
            b"hello"
        );
        assert_eq!(
            exec_sh(preview_in_root_script(nl_root, "assets/ok.txt", 64)).stdout,
            b"real"
        );
        assert_eq!(
            exec_sh(preview_in_root_script(nl_root, "assets/trailing\n", 64)).stdout,
            b"nl"
        );
        assert_eq!(
            exec_sh(preview_in_root_script(nl_root, "assets/a'\"line\n.txt", 64)).stdout,
            b"quoted"
        );
        assert!(
            !exec_sh(preview_in_root_script(nl_root, "assets/only-decoy.txt", 64))
                .status
                .success()
        );

        for rel in [
            ".env",
            "assets/../assets/ok.txt",
            "../outside/secret.txt",
            "/assets/ok.txt",
            "assets//ok.txt",
            "assets/",
            "assets/escape.txt",
            "assets/outdir/secret.txt",
            "assets/alias.txt",
            "assets/.hidden",
            "assets/missing.txt",
        ] {
            let out = exec_sh(preview_in_root_script(root_str, rel, 64));
            assert!(!out.status.success() && out.stdout.is_empty(), "{rel}");
        }

        let leaf_link = exec_sh(preview_script(
            root.join("assets/escape.txt").to_str().unwrap(),
            64,
        ));
        assert!(!leaf_link.status.success());
        assert!(
            String::from_utf8_lossy(&leaf_link.stderr)
                .contains("Symbolic links are not previewed.")
        );
    }
}
