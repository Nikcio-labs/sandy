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

    fn clipped_to(&self, max: u64) -> String {
        clipped(&self.bytes, max, self.truncated)
    }

    fn detail(&self, max: u64, what: &str) -> Option<String> {
        let text = self.clipped_to(max);
        if !text.is_empty() {
            return Some(text);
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

fn clipped(bytes: &[u8], max: u64, truncated: bool) -> String {
    let raw = String::from_utf8_lossy(bytes);
    let text = raw.trim_matches(|c: char| c.is_whitespace() || c == '\0');
    let max = usize::try_from(max).unwrap_or(usize::MAX);
    let (text, cut) = if text.len() > max {
        let mut end = max;
        while end > 0 && !text.is_char_boundary(end) {
            end -= 1;
        }
        (&text[..end], true)
    } else {
        (text, truncated)
    };
    if text.is_empty() {
        String::new()
    } else if cut {
        format!("{text}…")
    } else {
        text.to_owned()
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
    let detail = match (stderr.detail(stderr.limit, "error output"), status.code()) {
        (Some(detail), _) => detail,
        (None, Some(255)) => "OpenSSH could not connect to the sandbox or the connection closed abnormally. Check that the sandbox is running and SSH access is set up (run `sbx setup ssh`), then retry.".to_owned(),
        (None, _) => "no error output from SSH.".to_owned(),
    };
    format!("SSH failed ({label}): {detail}")
}

fn timeout_message(timeout: Duration, stderr: &Capture) -> String {
    let seconds = timeout.as_secs();
    let unit = if seconds == 1 { "second" } else { "seconds" };
    match stderr.detail(stderr.limit, "error output") {
        Some(detail) => format!("SSH timed out after {seconds} {unit}: {detail}"),
        None => format!("SSH timed out after {seconds} {unit}."),
    }
}

fn excessive_stderr_message(stderr: &Capture) -> String {
    match stderr.detail(stderr.limit, "error output") {
        Some(detail) => format!("SSH produced too much error output: {detail}"),
        None => "SSH produced too much error output.".to_owned(),
    }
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

fn create_file_script(dir: &str, name: &str) -> String {
    let dir = shell_quote(dir);
    let name = shell_quote(name);
    format!(
        r#"dir={dir}
name={name}
cd -P -- "$dir" || exit 1
if test -e "./$name" || test -L "./$name"; then
    echo 'An item with that name already exists.' >&2; exit 1
fi
(set -C; : > "./$name") || exit 1
printf '%s\0' "${{PWD%/}}/$name""#
    )
}

fn create_folder_script(dir: &str, name: &str) -> String {
    let dir = shell_quote(dir);
    let name = shell_quote(name);
    format!(
        r#"dir={dir}
name={name}
cd -P -- "$dir" || exit 1
if test -e "./$name" || test -L "./$name"; then
    echo 'An item with that name already exists.' >&2; exit 1
fi
mkdir -- "./$name" || exit 1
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
    parse_path(run(host, &create_file_script(dir, name), None, None)?)
}

pub fn create_folder(host: &str, dir: &str, name: &str) -> Result<String, String> {
    parse_path(run(host, &create_folder_script(dir, name), None, None)?)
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

    fn fake_ssh(body: &str) -> (tempfile::TempDir, std::path::PathBuf) {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("ssh");
        std::fs::write(&path, format!("#!/bin/sh\n{body}\n")).unwrap();
        std::fs::set_permissions(&path, std::fs::Permissions::from_mode(0o755)).unwrap();
        (dir, path)
    }

    fn test_limits() -> Limits {
        Limits {
            timeout: Duration::from_secs(2),
            stdout: 1024,
            stderr: 1024,
        }
    }

    #[test]
    fn passes_host_and_script_verbatim_as_single_arguments() {
        let (_dir, ssh) = fake_ssh(r#"printf '%s\0' "$@""#);
        let script = "target='a b'\nprintf '%s' \"$target\"";
        let output = run_with(&ssh, "demo.sbx", script, None, None, &test_limits()).unwrap();
        let mut records = output.split(|&b| b == 0).collect::<Vec<_>>();
        assert_eq!(records.pop(), Some(b"".as_slice()));
        let mut expected: Vec<&[u8]> = OPTIONS.iter().map(|arg| arg.as_bytes()).collect();
        expected.extend([b"-T".as_slice(), b"--", b"demo.sbx", script.as_bytes()]);
        assert_eq!(records, expected);
    }

    #[test]
    fn connection_failure_without_stderr_is_actionable() {
        let (_dir, ssh) = fake_ssh("exit 255");
        let error = run_with(&ssh, "demo.sbx", "true", None, None, &test_limits()).unwrap_err();
        assert!(error.starts_with("SSH failed (exit code 255): "), "{error}");
        assert!(error.contains("sbx setup ssh"), "{error}");
        assert!(!error.trim_end().ends_with(':'), "{error}");
    }

    #[test]
    fn uses_pipes_for_captured_stdout_and_stderr() {
        let (_dir, ssh) =
            fake_ssh("test -p /dev/stdout && test -p /dev/stderr && printf '/work\\0dsrc\\0'");
        let output = run_with(&ssh, "demo.sbx", "true", None, None, &test_limits()).unwrap();
        assert_eq!(output, b"/work\0dsrc\0");
    }

    #[test]
    fn failure_ignores_stdout_when_stderr_is_empty_and_truncates_stderr() {
        let (_dir, ssh) =
            fake_ssh("printf '/home/agent/workspace\\0dsrc\\0fREADME.md\\0'; exit 255");
        let error = run_with(&ssh, "demo.sbx", "true", None, None, &test_limits()).unwrap_err();
        assert!(error.starts_with("SSH failed (exit code 255): "), "{error}");
        assert!(error.contains("sbx setup ssh"), "{error}");
        assert!(!error.contains("/home/agent/workspace"), "{error}");

        let (_dir, ssh) = fake_ssh("printf 'partial stdout'; exit 1");
        let error = run_with(&ssh, "demo.sbx", "true", None, None, &test_limits()).unwrap_err();
        assert_eq!(error, "SSH failed (exit code 1): no error output from SSH.");

        let (_dir, ssh) = fake_ssh("printf 'Permission denied' >&2; exit 255");
        let error = run_with(&ssh, "demo.sbx", "true", None, None, &test_limits()).unwrap_err();
        assert_eq!(error, "SSH failed (exit code 255): Permission denied");

        let (_dir, ssh) = fake_ssh("printf '0123456789abcdef' >&2; exit 7");
        let limits = Limits {
            stderr: 8,
            ..test_limits()
        };
        let error = run_with(&ssh, "demo.sbx", "true", None, None, &limits).unwrap_err();
        assert_eq!(error, "SSH failed (exit code 7): 01234567…");
    }

    #[test]
    fn failed_command_reports_stderr_even_when_stdout_exceeds_limit() {
        let (_dir, ssh) = fake_ssh(
            "i=0; while [ $i -lt 40 ]; do printf 'o'; printf 'e' >&2; i=$((i+1)); done; exit 7",
        );
        let limits = Limits {
            stdout: 16,
            stderr: 8,
            ..test_limits()
        };
        let error = run_with(&ssh, "demo.sbx", "true", None, None, &limits).unwrap_err();
        assert!(
            error.starts_with("SSH failed (exit code 7): eeeeeeee…"),
            "{error}"
        );
        assert!(!error.contains("too large"), "{error}");
    }

    #[test]
    fn runaway_stderr_is_stopped_and_truncated_with_marker() {
        let (_dir, ssh) = fake_ssh("head -c 131072 /dev/zero | tr '\\000' x >&2\nexec sleep 10");
        let limits = Limits {
            timeout: Duration::from_secs(5),
            stderr: 8,
            ..test_limits()
        };
        let started = Instant::now();
        let error = run_with(&ssh, "demo.sbx", "true", None, None, &limits).unwrap_err();
        assert!(
            error.starts_with("SSH produced too much error output: xxxxxxxx…"),
            "{error}"
        );
        assert!(started.elapsed() < Duration::from_secs(5));

        // Fast runaway streams can exit from SIGPIPE before the next poll interval.
        let (_dir, ssh) = fake_ssh("head -c 262144 /dev/zero | tr '\\000' x >&2");
        let error = run_with(&ssh, "demo.sbx", "true", None, None, &limits).unwrap_err();
        assert!(
            error.starts_with("SSH produced too much error output: xxxxxxxx…"),
            "{error}"
        );

        let (_dir, ssh) = fake_ssh("head -c 262144 /dev/zero");
        let limits = Limits {
            timeout: Duration::from_secs(5),
            stdout: 16,
            ..test_limits()
        };
        let error = run_with(&ssh, "demo.sbx", "true", None, None, &limits).unwrap_err();
        assert_eq!(error, "SSH response too large. Try a smaller folder.");
    }

    #[test]
    fn read_failure_keeps_actionable_ssh_failure_context() {
        let status = ExitStatus::from_raw(1 << 8);
        let stderr = Capture {
            bytes: Vec::new(),
            limit: DIAGNOSTIC_LIMIT,
            truncated: false,
            error: Some("simulated read failure".into()),
        };
        let message = failure_message(&status, &stderr);
        assert!(
            message.starts_with("SSH failed (exit code 1): "),
            "{message}"
        );
        assert!(
            message.contains("could not read SSH error output: simulated read failure"),
            "{message}"
        );
    }

    #[test]
    fn oversized_stdout_is_rejected_and_timeout_includes_stderr() {
        let (_dir, ssh) = fake_ssh("printf '%s' '01234567890123456789'");
        let limits = Limits {
            stdout: 16,
            ..test_limits()
        };
        let error = run_with(&ssh, "demo.sbx", "true", None, None, &limits).unwrap_err();
        assert_eq!(error, "SSH response too large. Try a smaller folder.");

        let (_dir, ssh) = fake_ssh("printf 'waiting for host' >&2\nexec sleep 10");
        let limits = Limits {
            timeout: Duration::from_secs(1),
            ..test_limits()
        };
        let started = Instant::now();
        let error = run_with(&ssh, "demo.sbx", "true", None, None, &limits).unwrap_err();
        assert!(
            error.starts_with("SSH timed out after 1 second: "),
            "{error}"
        );
        assert!(error.contains("waiting for host"), "{error}");
        assert!(started.elapsed() < Duration::from_secs(5));
    }

    #[test]
    fn output_file_is_written_directly_without_a_capture_limit() {
        let (_dir, ssh) = fake_ssh("printf '%s' '0123456789abcdef0123456789'");
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("download");
        let limits = Limits {
            stdout: 4,
            ..test_limits()
        };
        let output = run_with(
            &ssh,
            "demo.sbx",
            "true",
            None,
            Some(File::create(&path).unwrap()),
            &limits,
        )
        .unwrap();
        assert!(output.is_empty());
        assert_eq!(std::fs::read(&path).unwrap(), b"0123456789abcdef0123456789");
    }

    #[test]
    fn prefers_user_local_opencode_then_the_next_installed_agent() {
        let home = std::env::temp_dir().join(format!("sandy-agents-{}", std::process::id()));
        std::fs::create_dir_all(home.join(".opencode/bin")).unwrap();
        let probe = || {
            Command::new("/bin/sh")
                .env("PATH", &home)
                .env("HOME", &home)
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
        std::fs::remove_dir_all(home).unwrap();
    }

    #[test]
    fn saves_do_not_overwrite_concurrent_edits() {
        let path = std::env::temp_dir().join(format!("sandy-edit-{}", std::process::id()));
        std::fs::write(&path, "original").unwrap();
        let save = || {
            let mut child = Command::new("sh")
                .arg("-c")
                .arg(save_script(path.to_str().unwrap(), 8, 3))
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
        assert!(save());
        assert_eq!(std::fs::read(&path).unwrap(), b"new");
        std::fs::write(&path, "external").unwrap();
        assert!(!save());
        assert_eq!(std::fs::read(&path).unwrap(), b"external");
        std::fs::remove_file(path).unwrap();
    }

    #[test]
    fn remote_scripts_preserve_binary_data_and_hostile_names_without_overwriting() {
        let dir = std::env::temp_dir().join(format!("sandy-ssh-{}", std::process::id()));
        std::fs::create_dir(&dir).unwrap();
        let path = dir.join("a' $(echo x);\nfile");
        let upload = |bytes: &[u8]| {
            let mut child = Command::new("sh")
                .arg("-c")
                .arg(upload_script(path.to_str().unwrap(), 3))
                .stdin(Stdio::piped())
                .stderr(Stdio::null())
                .spawn()
                .unwrap();
            child.stdin.take().unwrap().write_all(bytes).unwrap();
            child.wait().unwrap().success()
        };
        assert!(!upload(b"ab"));
        assert!(!path.exists());
        assert!(upload(b"a\0\xff"));
        assert!(!upload(b"new"));
        assert_eq!(std::fs::read(path).unwrap(), b"a\0\xff");
        let listing = Command::new("sh")
            .arg("-c")
            .arg(list_script(dir.to_str().unwrap()))
            .output()
            .unwrap();
        assert!(listing.stdout.ends_with(b"\0fa' $(echo x);\nfile\0"));
        std::fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn create_rename_and_delete_scripts_handle_hostile_names_and_symlinks() {
        let dir = std::env::temp_dir().join(format!(
            "sandy-fs-actions-{}-{}",
            std::process::id(),
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        ));
        std::fs::create_dir(&dir).unwrap();
        let canonical = std::fs::canonicalize(&dir).unwrap();
        let dir_str = canonical.to_str().unwrap();
        let exec = |script: String| Command::new("sh").arg("-c").arg(script).output().unwrap();

        let created_file = exec(create_file_script(dir_str, "-draft '1'.md"));
        assert!(created_file.status.success());
        let file_path = parse_path(created_file.stdout).unwrap();
        assert_eq!(file_path, format!("{dir_str}/-draft '1'.md"));
        assert!(canonical.join("-draft '1'.md").is_file());

        // Duplicate create fails.
        assert!(
            !exec(create_file_script(dir_str, "-draft '1'.md"))
                .status
                .success()
        );

        let created_dir = exec(create_folder_script(dir_str, "sub dir"));
        assert!(created_dir.status.success());
        let folder_path = parse_path(created_dir.stdout).unwrap();
        assert_eq!(folder_path, format!("{dir_str}/sub dir"));
        assert!(canonical.join("sub dir").is_dir());

        // Duplicate folder create fails.
        assert!(
            !exec(create_folder_script(dir_str, "sub dir"))
                .status
                .success()
        );

        // Create a nested file so non-empty folder delete is exercised.
        let nested = exec(create_file_script(&folder_path, "inside.txt"));
        assert!(nested.status.success());

        // Rename file to a hostile name with newline and quotes.
        let renamed_file = exec(rename_script(&file_path, "renamed\n'file'.md"));
        assert!(renamed_file.status.success());
        let new_file_path = parse_path(renamed_file.stdout).unwrap();
        assert_eq!(new_file_path, format!("{dir_str}/renamed\n'file'.md"));
        assert!(!canonical.join("-draft '1'.md").exists());
        assert!(canonical.join("renamed\n'file'.md").is_file());

        // Rename must not overwrite an existing entry.
        assert!(
            !exec(rename_script(&new_file_path, "sub dir"))
                .status
                .success()
        );
        assert!(canonical.join("renamed\n'file'.md").is_file());
        assert!(canonical.join("sub dir").is_dir());

        // Rename folder.
        let renamed_dir = exec(rename_script(&folder_path, "-renamed dir"));
        assert!(renamed_dir.status.success());
        let new_folder_path = parse_path(renamed_dir.stdout).unwrap();
        assert_eq!(new_folder_path, format!("{dir_str}/-renamed dir"));
        assert!(canonical.join("-renamed dir/inside.txt").is_file());

        // Symlink refusal for rename and delete.
        let link = canonical.join("sym");
        std::os::unix::fs::symlink(canonical.join("renamed\n'file'.md"), &link).unwrap();
        assert!(
            !exec(rename_script(link.to_str().unwrap(), "other"))
                .status
                .success()
        );
        assert!(!exec(delete_script(link.to_str().unwrap())).status.success());
        assert!(link.symlink_metadata().unwrap().file_type().is_symlink());
        std::fs::remove_file(&link).unwrap();

        // Delete file and non-empty folder.
        assert!(exec(delete_script(&new_file_path)).status.success());
        assert!(!canonical.join("renamed\n'file'.md").exists());
        assert!(exec(delete_script(&new_folder_path)).status.success());
        assert!(!canonical.join("-renamed dir").exists());

        // Deleting a missing item fails.
        assert!(!exec(delete_script(&new_file_path)).status.success());

        std::fs::remove_dir_all(canonical).unwrap();
    }

    fn unique_temp(label: &str) -> std::path::PathBuf {
        std::env::temp_dir().join(format!(
            "sandy-{label}-{}-{}",
            std::process::id(),
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        ))
    }

    struct PropertiesFixture {
        root: std::path::PathBuf,
        file: std::path::PathBuf,
        folder: std::path::PathBuf,
        empty: std::path::PathBuf,
        owner: String,
        group: String,
    }

    impl PropertiesFixture {
        fn new(label: &str) -> Self {
            use std::os::unix::fs::PermissionsExt;
            let root = unique_temp(label);
            let file = root.join("note '1'\n.txt");
            let folder = root.join("-sub '2'\n dir");
            let empty = root.join("-empty '3'\n dir");
            std::fs::create_dir_all(&folder).unwrap();
            std::fs::create_dir(&empty).unwrap();
            std::fs::write(&file, "hello").unwrap();
            std::fs::write(folder.join("a 'one'"), "1").unwrap();
            std::fs::write(folder.join("-b\nc"), "2").unwrap();
            for (path, mode) in [(&file, 0o640), (&folder, 0o750), (&empty, 0o750)] {
                std::fs::set_permissions(path, std::fs::Permissions::from_mode(mode)).unwrap();
            }
            let id = |flag: &str| {
                let out = Command::new("id").arg(flag).output().unwrap();
                assert!(out.status.success());
                String::from_utf8(out.stdout).unwrap().trim().to_owned()
            };
            Self {
                root,
                file,
                folder,
                empty,
                owner: id("-un"),
                group: id("-gn"),
            }
        }
    }

    impl Drop for PropertiesFixture {
        fn drop(&mut self) {
            let _ = std::fs::remove_dir_all(&self.root);
        }
    }

    fn write_executable(path: &std::path::Path, contents: &str) {
        std::fs::write(path, contents).unwrap();
        std::fs::set_permissions(path, std::os::unix::fs::PermissionsExt::from_mode(0o755))
            .unwrap();
    }

    fn parsed_fields(output: &std::process::Output) -> Vec<String> {
        assert!(
            output.status.success(),
            "{}",
            String::from_utf8_lossy(&output.stderr)
        );
        let raw = std::str::from_utf8(&output.stdout).unwrap();
        raw.strip_suffix('\0')
            .unwrap()
            .split('\0')
            .map(str::to_owned)
            .collect()
    }

    fn assert_fields(fields: &[String], expected: &[&str; 9]) {
        assert_eq!(fields.len(), 9, "{fields:?}");
        for (index, (actual, expected)) in fields.iter().zip(expected).enumerate() {
            assert_eq!(actual, expected, "field {index}: {fields:?}");
        }
    }

    #[test]
    fn properties_script_reports_file_flags_order_and_folder_counts() {
        let fixture = PropertiesFixture::new("props-gnu");
        let sh = which::which("sh").unwrap();
        let run_script = |path: &std::path::Path| {
            Command::new(&sh)
                .arg("-c")
                .arg(properties_script(path.to_str().unwrap()))
                .output()
                .unwrap()
        };

        let file_fields = parsed_fields(&run_script(&fixture.file));
        assert!(file_fields[6].parse::<u64>().unwrap() > 0);
        assert!(file_fields[7].parse::<u64>().is_ok());
        assert_fields(
            &file_fields,
            &[
                "regular file",
                "5",
                "640",
                "-rw-r-----",
                &fixture.owner,
                &fixture.group,
                &file_fields[6],
                &file_fields[7],
                "",
            ],
        );

        let folder_fields = parsed_fields(&run_script(&fixture.folder));
        let folder_size = folder_fields[1].parse::<u64>().unwrap().to_string();
        assert!(folder_fields[6].parse::<u64>().unwrap() > 0);
        assert!(folder_fields[7].parse::<u64>().is_ok());
        assert_fields(
            &folder_fields,
            &[
                "directory",
                &folder_size,
                "750",
                "drwxr-x---",
                &fixture.owner,
                &fixture.group,
                &folder_fields[6],
                &folder_fields[7],
                "2",
            ],
        );

        let empty_fields = parsed_fields(&run_script(&fixture.empty));
        let empty_size = empty_fields[1].parse::<u64>().unwrap().to_string();
        assert!(empty_fields[6].parse::<u64>().unwrap() > 0);
        assert!(empty_fields[7].parse::<u64>().is_ok());
        assert_fields(
            &empty_fields,
            &[
                "directory",
                &empty_size,
                "750",
                "drwxr-x---",
                &fixture.owner,
                &fixture.group,
                &empty_fields[6],
                &empty_fields[7],
                "0",
            ],
        );
    }

    #[test]
    fn properties_script_falls_back_when_stat_and_find_reject_gnu_format_options() {
        let fixture = PropertiesFixture::new("props-portable");
        let bin = fixture.root.join("bin");
        std::fs::create_dir(&bin).unwrap();
        let real_stat = which::which("stat").unwrap();
        let real_find = which::which("find").unwrap();
        let sh = which::which("sh").unwrap();

        let stat_script = format!(
            r#"#!/bin/sh
for arg in "$@"; do
    case "$arg" in
        --printf*) echo "stat: unrecognized option" >&2; exit 1 ;;
    esac
done
if [ "$1" = "-c" ] && [ "$2" = "%W" ]; then printf 'W\n'; exit 0; fi
if [ "$1" = "-c" ] && [ "$2" = "%s" ] && [ -n "$FAIL_PROPERTIES_STAT" ]; then exit 1; fi
exec {} "$@"
"#,
            shell_quote(real_stat.to_str().unwrap())
        );
        let find_script = format!(
            r#"#!/bin/sh
for arg in "$@"; do
    case "$arg" in
        -printf) echo "find: unrecognized: -printf" >&2; exit 1 ;;
    esac
done
exec {} "$@"
"#,
            shell_quote(real_find.to_str().unwrap())
        );
        write_executable(&bin.join("stat"), &stat_script);
        write_executable(&bin.join("find"), &find_script);

        let original_path = std::env::var_os("PATH").unwrap_or_default();
        let path = format!("{}:{}", bin.display(), original_path.to_string_lossy());
        let run_script = |target: &std::path::Path, fail_stat: bool| {
            let mut command = Command::new(&sh);
            command
                .arg("-c")
                .arg(properties_script(target.to_str().unwrap()))
                .env("PATH", &path);
            if fail_stat {
                command.env("FAIL_PROPERTIES_STAT", "1");
            }
            command.output().unwrap()
        };

        let file_fields = parsed_fields(&run_script(&fixture.file, false));
        assert!(file_fields[6].parse::<u64>().unwrap() > 1_000_000_000);
        assert_eq!(file_fields[7], "0");
        assert_fields(
            &file_fields,
            &[
                "regular file",
                "5",
                "640",
                "-rw-r-----",
                &fixture.owner,
                &fixture.group,
                &file_fields[6],
                "0",
                "",
            ],
        );

        let folder_fields = parsed_fields(&run_script(&fixture.folder, false));
        let folder_size = folder_fields[1].parse::<u64>().unwrap().to_string();
        assert!(folder_fields[6].parse::<u64>().unwrap() > 1_000_000_000);
        assert_eq!(folder_fields[7], "0");
        assert_fields(
            &folder_fields,
            &[
                "directory",
                &folder_size,
                "750",
                "drwxr-x---",
                &fixture.owner,
                &fixture.group,
                &folder_fields[6],
                "0",
                "2",
            ],
        );

        let empty_fields = parsed_fields(&run_script(&fixture.empty, false));
        let empty_size = empty_fields[1].parse::<u64>().unwrap().to_string();
        assert!(empty_fields[6].parse::<u64>().unwrap() > 1_000_000_000);
        assert_eq!(empty_fields[7], "0");
        assert_fields(
            &empty_fields,
            &[
                "directory",
                &empty_size,
                "750",
                "drwxr-x---",
                &fixture.owner,
                &fixture.group,
                &empty_fields[6],
                "0",
                "0",
            ],
        );

        let missing = fixture.root.join("missing");
        let missing_out = run_script(&missing, false);
        assert!(!missing_out.status.success());
        assert!(missing_out.stdout.is_empty());
        assert!(String::from_utf8_lossy(&missing_out.stderr).contains("Item not found."));

        let link = fixture.root.join("link");
        std::os::unix::fs::symlink(&fixture.file, &link).unwrap();
        let link_out = run_script(&link, false);
        assert!(!link_out.status.success());
        assert!(link_out.stdout.is_empty());
        assert!(String::from_utf8_lossy(&link_out.stderr).contains("Item not found."));

        let stat_failed = run_script(&fixture.file, true);
        assert!(!stat_failed.status.success());
        assert!(stat_failed.stdout.is_empty());
    }

    #[test]
    fn properties_script_probes_stat_on_root_and_stats_target_once() {
        let fixture = PropertiesFixture::new("props-gnu-probe");
        let bin = fixture.root.join("bin");
        std::fs::create_dir(&bin).unwrap();
        let real_stat = which::which("stat").unwrap();
        let sh = which::which("sh").unwrap();
        let log = fixture.root.join("stat.log");
        let target = fixture.file.to_str().unwrap();

        let stat_script = format!(
            r#"#!/bin/sh
printf '%s\0' "$*" >> "$LOG"
target={target}
for arg in "$@"; do
    if [ -n "$FAIL_PROPERTIES_STAT_TARGET" ] && [ "$arg" = "$target" ]; then
        echo "stat: permission denied" >&2
        exit 1
    fi
done
exec {} "$@"
"#,
            shell_quote(real_stat.to_str().unwrap()),
            target = shell_quote(target),
        );
        write_executable(&bin.join("stat"), &stat_script);

        let original_path = std::env::var_os("PATH").unwrap_or_default();
        let path = format!("{}:{}", bin.display(), original_path.to_string_lossy());
        let run_script = |fail_target: bool| {
            let mut command = Command::new(&sh);
            command
                .arg("-c")
                .arg(properties_script(target))
                .env("PATH", &path)
                .env("LOG", &log);
            if fail_target {
                command.env("FAIL_PROPERTIES_STAT_TARGET", "1");
            }
            command.output().unwrap()
        };

        let output = run_script(false);
        let fields = parsed_fields(&output);
        assert!(fields[6].parse::<u64>().unwrap() > 0);
        assert!(fields[7].parse::<u64>().is_ok());
        assert_fields(
            &fields,
            &[
                "regular file",
                "5",
                "640",
                "-rw-r-----",
                &fixture.owner,
                &fixture.group,
                &fields[6],
                &fields[7],
                "",
            ],
        );

        let log_bytes = std::fs::read(&log).unwrap();
        let log_text = std::str::from_utf8(&log_bytes).unwrap();
        let calls: Vec<&str> = log_text.strip_suffix('\0').unwrap().split('\0').collect();
        assert_eq!(calls.len(), 2, "{calls:?}");
        assert_eq!(calls[0], "--printf= -- /");
        assert!(calls[1].starts_with(r"--printf=%F\0"), "{calls:?}");
        assert!(calls[1].ends_with(&format!("-- {target}")), "{calls:?}");
        assert_eq!(log_text.matches(target).count(), 1, "{calls:?}");

        let failed = run_script(true);
        assert!(!failed.status.success());
        assert!(failed.stdout.is_empty());
        assert!(String::from_utf8_lossy(&failed.stderr).contains("permission denied"));
    }

    #[test]
    fn preview_scripts_reject_leaf_symlinks_and_confine_assets_to_root() {
        let base = std::env::temp_dir().join(format!(
            "sandy-preview-{}-{}",
            std::process::id(),
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        ));
        let root = base.join("root");
        let outside = base.join("outside");
        std::fs::create_dir_all(root.join("assets/nested")).unwrap();
        std::fs::create_dir_all(&outside).unwrap();
        std::fs::write(root.join("assets/ok.txt"), b"hello").unwrap();
        std::fs::write(root.join("assets/nested/deep.txt"), b"deep").unwrap();
        std::fs::write(root.join("assets/back\\slash.txt"), b"slash").unwrap();
        std::fs::write(root.join(".env"), b"secret").unwrap();
        std::fs::write(outside.join("secret.txt"), b"outside").unwrap();
        std::os::unix::fs::symlink(outside.join("secret.txt"), root.join("assets/escape.txt"))
            .unwrap();
        std::os::unix::fs::symlink(&outside, root.join("assets/outdir")).unwrap();
        std::os::unix::fs::symlink(root.join("assets/ok.txt"), root.join("assets/alias.txt"))
            .unwrap();
        std::os::unix::fs::symlink(&root, base.join("root-link")).unwrap();

        let exec = |script: String| Command::new("sh").arg("-c").arg(script).output().unwrap();
        let read_in_root =
            |root_dir: &str, rel: &str| exec(preview_in_root_script(root_dir, rel, 64));
        let root_str = root.to_str().unwrap();

        let ok = read_in_root(root_str, "assets/ok.txt");
        assert!(ok.status.success());
        assert_eq!(ok.stdout, b"hello");
        let deep = read_in_root(root_str, "assets/nested/deep.txt");
        assert!(deep.status.success());
        assert_eq!(deep.stdout, b"deep");
        let slash = read_in_root(root_str, "assets/back\\slash.txt");
        assert!(slash.status.success());
        assert_eq!(slash.stdout, b"slash");
        let via_root_link = read_in_root(base.join("root-link").to_str().unwrap(), "assets/ok.txt");
        assert!(via_root_link.status.success());
        assert_eq!(via_root_link.stdout, b"hello");

        for (root_dir, rel) in [
            (root_str, ".env"),
            (root_str, "assets/../assets/ok.txt"),
            (root_str, "../outside/secret.txt"),
            (root_str, "/assets/ok.txt"),
            (root_str, "assets//ok.txt"),
            (root_str, "assets/"),
            (root_str, "assets/escape.txt"),
            (root_str, "assets/outdir/secret.txt"),
            (root_str, "assets/alias.txt"),
            (root_str, "assets/.hidden"),
            (root_str, "assets/missing.txt"),
        ] {
            let out = read_in_root(root_dir, rel);
            assert!(
                !out.status.success() && out.stdout.is_empty(),
                "{rel} should have been rejected, got {:?}",
                String::from_utf8_lossy(&out.stdout)
            );
        }

        let direct = exec(preview_script(
            root.join("assets/ok.txt").to_str().unwrap(),
            64,
        ));
        assert!(direct.status.success());
        assert_eq!(direct.stdout, b"hello");
        let leaf_link = exec(preview_script(
            root.join("assets/escape.txt").to_str().unwrap(),
            64,
        ));
        assert!(!leaf_link.status.success());
        assert!(leaf_link.stdout.is_empty());
        assert!(
            String::from_utf8_lossy(&leaf_link.stderr)
                .contains("Symbolic links are not previewed."),
            "{:?}",
            String::from_utf8_lossy(&leaf_link.stderr)
        );
        let rejected_asset = read_in_root(root_str, "assets/escape.txt");
        assert!(
            String::from_utf8_lossy(&rejected_asset.stderr)
                .contains("Symbolic links are not served in HTML previews."),
            "{:?}",
            String::from_utf8_lossy(&rejected_asset.stderr)
        );

        std::fs::remove_dir_all(base).unwrap();
    }

    #[test]
    fn failed_commands_report_clipped_stderr_even_when_stdout_overflows() {
        let (_dir, ssh) = fake_ssh(
            "i=0; while [ $i -lt 200 ]; do printf 'o'; printf 'e' >&2; i=$((i+1)); done; printf 'fatal-prefix-xxxxxxxx' >&2; exit 7",
        );
        let limits = Limits {
            timeout: Duration::from_secs(5),
            stdout: 32,
            stderr: 16,
        };
        let error = run_with(&ssh, "demo.sbx", "true", None, None, &limits).unwrap_err();
        assert!(error.starts_with("SSH failed"), "{error}");
        assert!(
            error.contains("SSH failed (exit code 7): eeeeeeeeeeeeeeee…"),
            "{error}"
        );
        assert!(!error.contains("too large"), "{error}");

        let (_dir, ssh) = fake_ssh(
            "i=0; while [ $i -lt 100 ]; do printf 'warn' >&2; i=$((i+1)); done; printf 'ok'",
        );
        assert_eq!(
            run_with(&ssh, "demo.sbx", "true", None, None, &limits).unwrap(),
            b"ok"
        );

        let (_dir, ssh) =
            fake_ssh("i=0; while [ $i -lt 100 ]; do printf 'o'; i=$((i+1)); done; exit 0");
        assert_eq!(
            run_with(&ssh, "demo.sbx", "true", None, None, &limits).unwrap_err(),
            "SSH response too large. Try a smaller folder."
        );
    }

    #[test]
    fn preview_in_root_preserves_newline_paths_and_ignores_prefix_decoys() {
        let base = std::env::temp_dir().join(format!(
            "sandy-preview-lines-{}-{}",
            std::process::id(),
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        ));
        let newline_root = base.join("root\n");
        let decoy_root = base.join("root");
        let plain_root = base.join("plain");
        std::fs::create_dir_all(newline_root.join("assets")).unwrap();
        std::fs::create_dir_all(decoy_root.join("assets")).unwrap();
        std::fs::create_dir_all(plain_root.join("assets")).unwrap();
        std::fs::write(newline_root.join("assets/ok.txt"), b"real").unwrap();
        std::fs::write(decoy_root.join("assets/ok.txt"), b"decoy").unwrap();
        std::fs::write(decoy_root.join("assets/only-decoy.txt"), b"decoy-only").unwrap();
        let newline_name = "trailing\n";
        let quoted_name = "a'\"line\n.txt";
        std::fs::write(
            newline_root.join("assets").join(newline_name),
            b"newline-name",
        )
        .unwrap();
        std::fs::write(
            newline_root.join("assets").join(quoted_name),
            b"quoted-name",
        )
        .unwrap();
        std::fs::write(
            plain_root.join("assets").join(newline_name),
            b"plain-ending",
        )
        .unwrap();
        std::fs::write(plain_root.join("assets").join(quoted_name), b"plain-quoted").unwrap();

        let exec = |root_dir: &str, rel: &str| {
            Command::new("sh")
                .arg("-c")
                .arg(preview_in_root_script(root_dir, rel, 64))
                .output()
                .unwrap()
        };
        let newline_root_str = newline_root.to_str().unwrap();
        let ok = exec(newline_root_str, "assets/ok.txt");
        assert!(ok.status.success());
        assert_eq!(ok.stdout, b"real");
        let only_decoy = exec(newline_root_str, "assets/only-decoy.txt");
        assert!(!only_decoy.status.success());
        assert!(only_decoy.stdout.is_empty());
        let trailing = exec(newline_root_str, &format!("assets/{newline_name}"));
        assert!(trailing.status.success());
        assert_eq!(trailing.stdout, b"newline-name");
        let quoted = exec(newline_root_str, &format!("assets/{quoted_name}"));
        assert!(quoted.status.success());
        assert_eq!(quoted.stdout, b"quoted-name");

        let plain_root_str = plain_root.to_str().unwrap();
        let plain_trailing = exec(plain_root_str, &format!("assets/{newline_name}"));
        assert!(plain_trailing.status.success());
        assert_eq!(plain_trailing.stdout, b"plain-ending");
        let plain_quoted = exec(plain_root_str, &format!("assets/{quoted_name}"));
        assert!(plain_quoted.status.success());
        assert_eq!(plain_quoted.stdout, b"plain-quoted");

        std::fs::remove_dir_all(base).unwrap();
    }

    #[test]
    fn run_with_drains_large_stdout_and_stderr_to_eof_before_deciding() {
        let chunk = "0123456789abcdef0123456789abcdef";
        let run_script = |body: &str, stdout: u64, stderr: u64| {
            let (_dir, ssh) = fake_ssh(body);
            let limits = Limits {
                timeout: Duration::from_secs(10),
                stdout,
                stderr,
            };
            run_with(&ssh, "demo.sbx", "true", None, None, &limits)
        };

        let both_streams = format!(
            "chunk='{chunk}'
i=0
while [ $i -lt 5000 ]; do
    printf '%s' \"$chunk\"
    printf '%s' \"$chunk\" >&2
    i=$((i+1))
done
exit 0"
        );
        // Both streams exceed 128 KiB; concurrent pipe draining must finish without blocking and retain the full allowed stdout.
        let stdout = run_script(&both_streams, 160_000, 160_000).unwrap();
        assert_eq!(stdout.len(), 160_000);
        assert!(
            stdout
                .iter()
                .all(|&byte| byte == b'0' || byte.is_ascii_hexdigit())
        );

        let failed_body = format!(
            "chunk='{chunk}'
i=0
while [ $i -lt 5000 ]; do
    printf '%s' \"$chunk\"
    i=$((i+1))
done
printf '%s' \"$chunk\" >&2
exit 7"
        );
        // A failed status wins over a large stdout capture and reports only the clipped stderr prefix.
        assert_eq!(
            run_script(&failed_body, 160_000, 16).unwrap_err(),
            "SSH failed (exit code 7): 0123456789abcdef…"
        );

        let overflow = "i=0; while [ $i -lt 100 ]; do printf 'o'; i=$((i+1)); done; exit 0";
        assert_eq!(
            run_script(overflow, 32, 16).unwrap_err(),
            "SSH response too large. Try a smaller folder."
        );
    }
}
