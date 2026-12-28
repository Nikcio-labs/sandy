use super::{cli::HideConsole, terminal::shell_quote};
use std::fs::File;
use std::io::Read;
use std::process::{Command, Stdio};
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

fn run(
    host: &str,
    script: &str,
    input: Option<File>,
    output: Option<File>,
) -> Result<Vec<u8>, String> {
    let transfer = input.is_some() || output.is_some();
    let mut child = Command::new(executable()?)
        .args(OPTIONS)
        .args(["-T", "--", host, script])
        .hide_console()
        .stdin(input.map_or_else(Stdio::null, Stdio::from))
        .stdout(output.map_or_else(Stdio::piped, Stdio::from))
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|e| e.to_string())?;
    let stdout = child.stdout.take();
    let stderr = child.stderr.take();
    let drain = |mut pipe: Box<dyn Read + Send>, limit| {
        std::thread::spawn(move || {
            let mut bytes = Vec::new();
            pipe.by_ref()
                .take(limit + 1)
                .read_to_end(&mut bytes)
                .map_err(|e| e.to_string())?;
            if bytes.len() as u64 > limit {
                return Err("SSH response too large. Try a smaller folder.".to_owned());
            }
            Ok(bytes)
        })
    };
    let out = stdout.map(|pipe| drain(Box::new(pipe), 8 * 1024 * 1024 + 1));
    let err = stderr.map(|pipe| drain(Box::new(pipe), 8192));
    let deadline = Instant::now() + Duration::from_secs(if transfer { 600 } else { 20 });
    let status = loop {
        match child.try_wait() {
            Ok(Some(status)) => break status,
            Ok(None) if Instant::now() < deadline => std::thread::sleep(Duration::from_millis(15)),
            result => {
                let _ = child.kill();
                let _ = child.wait();
                return Err(result
                    .err()
                    .map_or_else(|| "SSH timed out.".into(), |e| e.to_string()));
            }
        }
    };
    let collect = |handle: Option<std::thread::JoinHandle<Result<Vec<u8>, String>>>| {
        handle.map_or(Ok(Vec::new()), |h| {
            h.join().map_err(|_| "SSH read failed.")?
        })
    };
    let bytes = collect(out)?;
    if !status.success() {
        return Err(format!(
            "SSH failed ({status}): {}",
            String::from_utf8_lossy(&collect(err)?).trim()
        ));
    }
    Ok(bytes)
}

fn list_script(path: &str) -> String {
    let target = if path.is_empty() {
        "\"$HOME\"".into()
    } else {
        shell_quote(path)
    };
    // NUL is the only separator excluded from Linux file names.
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

pub fn vscode_uri(host: &str) -> String {
    format!("vscode://vscode-remote/ssh-remote+{host}/")
}

pub fn preview(host: &str, path: &str, limit: usize) -> Result<Vec<u8>, String> {
    let file = shell_quote(path);
    run(
        host,
        &format!("test -f {file} && head -c {limit} -- {file}"),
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
tmp=$(mktemp -- "${{dest}}.XXXXXX") || exit 1
trap 'rm -f -- "$tmp"' EXIT
cat > "$tmp" && test "$(wc -c < "$tmp")" = {size} && mv -nT -- "$tmp" "$dest" || exit 1
if test -e "$tmp"; then echo 'File already exists.' >&2; exit 1; fi"#
    )
}

fn save_script(path: &str, original: usize, size: usize) -> String {
    let file = shell_quote(path);
    // Both versions travel over stdin. Compare the original with the current file before committing the replacement.
    format!(
        r#"dest={file}
dir=$(mktemp -d -- "${{dest}}.XXXXXX") || exit 1
trap 'rm -f -- "$dir/new" "$dir/old"; rmdir -- "$dir"' EXIT
head -c {original} > "$dir/old" && cat > "$dir/new" && test "$(wc -c < "$dir/new")" = {size} || exit 1
if ! test -f "$dest" || test -L "$dest" || ! cmp -s -- "$dest" "$dir/old"; then
    echo 'File changed outside the editor. Copy your edits and reload before saving.' >&2; exit 1
fi
test -w "$dest" && chmod --reference="$dest" "$dir/new" && mv -fT -- "$dir/new" "$dest""#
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

#[cfg(all(test, target_os = "linux"))]
#[allow(clippy::unwrap_used)]
mod tests {
    use super::*;
    use std::io::Write;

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
}
