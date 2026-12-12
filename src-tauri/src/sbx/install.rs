//! Installing the `sbx` CLI per platform (Homebrew, WinGet, apt).
//!
//! The install runs in a visible terminal, not captured by Sandy: sudo and
//! WinGet confirmation prompts need a real console the user can answer, and
//! the output must stay readable. Sandy only verifies the result afterwards.

use super::cli::is_sbx_installed;

/// Open a terminal that runs the platform's installer. An already installed
/// CLI needs no install; the wizard skips straight past.
pub fn open_installer_terminal() -> Result<(), String> {
    if is_sbx_installed() {
        return Ok(());
    }
    #[cfg(target_os = "macos")]
    {
        open_macos_installer()
    }
    #[cfg(target_os = "windows")]
    {
        open_windows_installer()
    }
    #[cfg(target_os = "linux")]
    {
        open_linux_installer()
    }
    #[cfg(not(any(target_os = "macos", target_os = "windows", target_os = "linux")))]
    {
        Err("This platform is not supported yet.".to_string())
    }
}

/// macOS: Homebrew is the documented install path. The install command is
/// one line per statement: AppleScript string literals cannot span lines.
#[cfg(target_os = "macos")]
fn open_macos_installer() -> Result<(), String> {
    let script = "if ! command -v brew >/dev/null 2>&1; then echo \"Homebrew is required to install sbx. Install it from https://brew.sh and try this step again.\"; else brew install docker/tap/sbx; echo; if command -v sbx >/dev/null 2>&1; then echo \"Install finished. You can close this window.\"; else echo \"Installation failed. Scroll up for details.\"; fi; fi; echo \"Press Enter to close this window.\"; read _";
    let shell_command = format!(
        "/bin/sh -c {}",
        sandy_external::sbx::terminal::shell_quote(script)
    );
    sandy_external::sbx::terminal::open_macos_terminal(&shell_command)
}

/// Windows: WinGet installs the per-user MSI; the terminal stays open
/// (`-NoExit`) so confirmation prompts and output remain readable. sbx is
/// called by full path: the installer's PATH change only reaches processes
/// started afterwards.
#[cfg(target_os = "windows")]
fn open_windows_installer() -> Result<(), String> {
    let script = "winget install -h Docker.sbx\necho ''\nif (Test-Path \"$env:LOCALAPPDATA\\DockerSandboxes\\bin\\sbx.exe\") { echo 'Install finished. You can close this window and return to Sandy.' } else { echo 'Installation failed. Scroll up for details.' }";
    let powershell_args = ["-NoProfile", "-NoExit", "-Command", script];
    sandy_external::sbx::terminal::open_windows_terminal(
        std::path::Path::new("powershell.exe"),
        &powershell_args,
        script,
    )
}

/// Linux (Ubuntu/Debian): add Docker's apt repository and install the
/// docker-sbx package, then add the current user to the kvm group for
/// local sandboxes. Mirrors https://docs.docker.com/ai/sandboxes/install/.
#[cfg(target_os = "linux")]
fn open_linux_installer() -> Result<(), String> {
    if !std::path::Path::new("/usr/bin/apt-get").exists() {
        return Err(
            "Only Ubuntu/Debian systems are supported by the automatic installer.\n\
             See https://docs.docker.com/ai/sandboxes/install/ for manual instructions."
                .to_string(),
        );
    }
    // The install script runs as root via `sudo sh`, so it must be
    // downloaded to a private (mode 600) file the invoking user owns; a
    // predictable /tmp path would let another local user swap its content.
    // The trap removes it even when the script aborts early.
    let script = r#"tmpfile="$(mktemp)" || exit 1
trap 'rm -f "$tmpfile"' EXIT
if curl -fsSL https://get.docker.com -o "$tmpfile" && sudo REPO_ONLY=1 sh "$tmpfile" && sudo apt-get install -y docker-sbx; then
  sudo usermod -aG kvm "$(logname 2>/dev/null || id -un)" || echo "warning: could not add user to the kvm group" >&2
  echo
  echo "Install finished. You can close this window and return to Sandy."
else
  echo "Installation failed. Scroll up for details."
fi
echo "Press Enter to close this window."
read _
"#;
    sandy_external::sbx::terminal::open_linux_terminal(
        std::path::Path::new("bash"),
        &["-c", script],
    )
}
