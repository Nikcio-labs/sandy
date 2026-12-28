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

// Prefer GNU stat --printf for NUL-delimited fields, but fall back to portable stat/find flags on sandbox images that ship BusyBox tools.
fn properties_script(path: &str) -> String {
    let path = shell_quote(path);
    format!(
        r#"export LC_ALL=C
target={path}
if ! test -e "$target" || test -L "$target"; then
    echo 'Item not found.' >&2; exit 1
fi
if stat --printf='%F\0%s\0%a\0%A\0%U\0%G\0%Y\0%W\0' -- "$target" >/dev/null 2>&1; then
    stat --printf='%F\0%s\0%a\0%A\0%U\0%G\0%Y\0%W\0' -- "$target" || exit 1
else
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

    #[test]
    fn properties_script_reports_file_and_folder_metadata() {
        let dir = std::env::temp_dir().join(format!(
            "sandy-props-{}-{}",
            std::process::id(),
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        ));
        std::fs::create_dir(&dir).unwrap();
        let file = dir.join("note '1'\n.txt");
        std::fs::write(&file, "hello").unwrap();
        let folder = dir.join("sub");
        std::fs::create_dir(&folder).unwrap();
        std::fs::write(folder.join("a"), "1").unwrap();
        std::fs::write(folder.join("b"), "2").unwrap();

        let file_out = Command::new("sh")
            .arg("-c")
            .arg(properties_script(file.to_str().unwrap()))
            .output()
            .unwrap();
        assert!(file_out.status.success());
        let file_fields: Vec<&str> = std::str::from_utf8(&file_out.stdout)
            .unwrap()
            .strip_suffix('\0')
            .unwrap()
            .split('\0')
            .collect();
        assert_eq!(file_fields.len(), 9);
        assert_eq!(file_fields[0], "regular file");
        assert_eq!(file_fields[1], "5");
        assert_eq!(file_fields[8], "");

        let dir_out = Command::new("sh")
            .arg("-c")
            .arg(properties_script(folder.to_str().unwrap()))
            .output()
            .unwrap();
        assert!(dir_out.status.success());
        let dir_fields: Vec<&str> = std::str::from_utf8(&dir_out.stdout)
            .unwrap()
            .strip_suffix('\0')
            .unwrap()
            .split('\0')
            .collect();
        assert_eq!(dir_fields.len(), 9);
        assert_eq!(dir_fields[0], "directory");
        assert_eq!(dir_fields[8].trim(), "2");

        std::fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn properties_script_falls_back_when_stat_and_find_reject_gnu_format_options() {
        let root = std::env::temp_dir().join(format!(
            "sandy-props-portable-{}-{}",
            std::process::id(),
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        ));
        let bin = root.join("bin");
        let work = root.join("work");
        std::fs::create_dir_all(&bin).unwrap();
        std::fs::create_dir_all(&work).unwrap();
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
        for (name, contents) in [("stat", stat_script), ("find", find_script)] {
            let path = bin.join(name);
            std::fs::write(&path, contents).unwrap();
            std::fs::set_permissions(&path, std::os::unix::fs::PermissionsExt::from_mode(0o755))
                .unwrap();
        }

        let file = work.join("note '1'\n.txt");
        std::fs::write(&file, "hello").unwrap();
        let folder = work.join("sub");
        std::fs::create_dir(&folder).unwrap();
        std::fs::write(folder.join("a"), "1").unwrap();
        std::fs::write(folder.join("b"), "2").unwrap();

        let original_path = std::env::var_os("PATH").unwrap_or_default();
        let path = format!("{}:{}", bin.display(), original_path.to_string_lossy());
        let run_script = |script: String| {
            Command::new(&sh)
                .arg("-c")
                .arg(script)
                .env("PATH", &path)
                .output()
                .unwrap()
        };

        let file_out = run_script(properties_script(file.to_str().unwrap()));
        assert!(
            file_out.status.success(),
            "{}",
            String::from_utf8_lossy(&file_out.stderr)
        );
        let file_fields: Vec<&str> = std::str::from_utf8(&file_out.stdout)
            .unwrap()
            .strip_suffix('\0')
            .unwrap()
            .split('\0')
            .collect();
        assert_eq!(file_fields.len(), 9);
        assert_eq!(file_fields[0], "regular file");
        assert_eq!(file_fields[1], "5");
        assert_eq!(file_fields[8], "");

        let dir_out = run_script(properties_script(folder.to_str().unwrap()));
        assert!(
            dir_out.status.success(),
            "{}",
            String::from_utf8_lossy(&dir_out.stderr)
        );
        let dir_fields: Vec<&str> = std::str::from_utf8(&dir_out.stdout)
            .unwrap()
            .strip_suffix('\0')
            .unwrap()
            .split('\0')
            .collect();
        assert_eq!(dir_fields.len(), 9);
        assert_eq!(dir_fields[0], "directory");
        assert_eq!(dir_fields[8].trim(), "2");

        std::fs::remove_dir_all(root).unwrap();
    }
}
