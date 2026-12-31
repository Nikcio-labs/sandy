use crate::sbx::cli::{HideConsole, first_executable};
use std::path::PathBuf;
use std::process::{Command, Stdio};

fn executable() -> Result<PathBuf, String> {
    let mut candidates = Vec::new();
    #[cfg(windows)]
    {
        // Avoid passing remote paths through code.cmd, where % escapes are shell syntax.
        if let Ok(shim) = which::which("code.cmd")
            && let Some(root) = shim.parent().and_then(|bin| bin.parent())
        {
            candidates.push(root.join("Code.exe"));
        }
        candidates.push("Code.exe".into());
        if let Some(local) = std::env::var_os("LOCALAPPDATA") {
            candidates.push(PathBuf::from(local).join("Programs/Microsoft VS Code/Code.exe"));
        }
        for root in ["ProgramFiles", "ProgramFiles(x86)"]
            .into_iter()
            .filter_map(std::env::var_os)
        {
            candidates.push(PathBuf::from(root).join("Microsoft VS Code/Code.exe"));
        }
    }
    #[cfg(not(windows))]
    candidates.push("code".into());
    #[cfg(target_os = "macos")]
    {
        let cli = "Applications/Visual Studio Code.app/Contents/Resources/app/bin/code";
        candidates.push(PathBuf::from("/").join(cli));
        if let Some(home) = std::env::var_os("HOME") {
            candidates.push(PathBuf::from(home).join(cli));
        }
    }
    #[cfg(target_os = "linux")]
    candidates.extend(["/usr/bin/code".into(), "/snap/bin/code".into()]);
    first_executable(&candidates).ok_or_else(|| {
        "Install VS Code with Remote – SSH and make the code launcher available.".into()
    })
}

fn folder_uri(host: &str, workspace: &str) -> Result<String, String> {
    if !workspace.starts_with('/') || workspace.chars().any(char::is_control) {
        return Err("The sandbox did not report an absolute workspace directory.".into());
    }
    let mut uri = reqwest::Url::parse(&format!("vscode-remote://ssh-remote+{host}/"))
        .map_err(|e| e.to_string())?;
    uri.path_segments_mut()
        .map_err(|_| "Invalid remote host.")?
        .clear()
        .extend(workspace[1..].split('/'));
    Ok(uri.into())
}

pub fn open_remote(host: &str, workspace: &str) -> Result<(), String> {
    let folder = folder_uri(host, workspace)?;
    let mut child = Command::new(executable()?)
        .args(["--new-window", "--folder-uri", &folder])
        .hide_console()
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .spawn()
        .map_err(|e| format!("Could not launch VS Code: {e}"))?;
    // Code.exe may own the new window for its entire lifetime.
    std::thread::spawn(move || {
        let _ = child.wait();
    });
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn remote_folder_is_one_uri_even_with_reserved_path_characters() {
        assert_eq!(
            folder_uri("web.sbx", "/Users/me/a #1/100%?/猫"),
            Ok("vscode-remote://ssh-remote+web.sbx/Users/me/a%20%231/100%25%3F/%E7%8C%AB".into())
        );
        assert!(folder_uri("web.sbx", "C:\\host").is_err());
        assert!(folder_uri("web.sbx", "unexpected output\n/workspace").is_err());
    }
}
