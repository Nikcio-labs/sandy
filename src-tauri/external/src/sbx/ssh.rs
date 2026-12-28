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
    let out = stdout.map(|pipe| drain(Box::new(pipe), 4 * 1024 * 1024));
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
    run(host, &list_script(path), None, None)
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
    // Stage alongside the target so publishing is atomic and never follows or replaces an existing link.
    let file = shell_quote(path);
    format!(
        r#"dest={file}
tmp=$(mktemp -- "${{dest}}.XXXXXX") || exit 1
trap 'rm -f -- "$tmp"' EXIT
cat > "$tmp" && test "$(wc -c < "$tmp")" = {size} && ln -T -- "$tmp" "$dest""#
    )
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
