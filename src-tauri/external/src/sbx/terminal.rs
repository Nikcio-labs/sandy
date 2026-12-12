//! Native terminal launching and the quoting each platform needs.
//!
//! Installation and sandbox terminals differ only in the command they run;
//! choosing an emulator, keeping the window visible, and reaping the launcher
//! are platform mechanics shared here. The commands themselves stay in Sandy.

#[cfg(any(target_os = "linux", target_os = "macos", target_os = "windows"))]
use std::process::Command;
#[cfg(target_os = "linux")]
use std::process::Stdio;

#[cfg(target_os = "windows")]
use crate::sbx::cli::HideConsole;

/// Quote one shell word for POSIX shells.
pub fn shell_quote(value: &str) -> String {
    format!("'{}'", value.replace('\'', "'\\''"))
}

/// Quote one string literal inside an AppleScript `do script`.
pub fn applescript_quote(value: &str) -> String {
    format!("\"{}\"", value.replace('\\', "\\\\").replace('"', "\\\""))
}

/// Quote one PowerShell string literal.
pub fn powershell_quote(value: &str) -> String {
    format!("'{}'", value.replace('\'', "''"))
}

/// Wait briefly for launch failures, then transfer ownership to a waiter.
/// Terminal sessions may last hours; dropping Child without waiting leaks
/// zombies on Unix. No pipes are held open by the long-lived terminal.
#[cfg(any(target_os = "linux", target_os = "windows"))]
fn spawn_terminal(mut command: Command) -> Result<(), String> {
    // A Windows CREATE_NEW_CONSOLE must get real console handles, rather
    // than explicitly redirecting its interactive PowerShell to NUL.
    #[cfg(not(windows))]
    command
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null());
    let mut child = command
        .spawn()
        .map_err(|e| format!("could not launch terminal: {e}"))?;
    std::thread::sleep(std::time::Duration::from_millis(100));
    match child.try_wait() {
        Ok(Some(status)) if status.success() => Ok(()),
        Ok(Some(status)) => Err(format!(
            "terminal launcher failed (exit {})",
            status.code().unwrap_or(-1)
        )),
        result => {
            std::thread::spawn(move || {
                let _ = child.wait();
            });
            result
                .map(|_| ())
                .map_err(|e| format!("could not check terminal launcher: {e}"))
        }
    }
}

/// Open the first available Linux terminal emulator with `program` and its
/// arguments. Every supported emulator accepts a program and argv rather than
/// a shell command string; flags such as `--command` concatenate or reparse
/// arguments and are deliberately avoided.
#[cfg(target_os = "linux")]
pub fn open_linux_terminal(program: &std::path::Path, args: &[&str]) -> Result<(), String> {
    const TERMINALS: [(&str, &str); 5] = [
        ("x-terminal-emulator", "-e"),
        ("gnome-terminal", "--"),
        ("konsole", "-e"),
        ("xfce4-terminal", "-x"),
        ("xterm", "-e"),
    ];
    let mut failures = Vec::new();
    for (terminal, separator) in TERMINALS {
        if let Ok(launcher) = which::which(terminal) {
            let mut command = Command::new(launcher);
            command.arg(separator).arg(program).args(args);
            match spawn_terminal(command) {
                Ok(()) => return Ok(()),
                Err(e) => failures.push(format!("{terminal}: {e}")),
            }
        }
    }
    Err(format!(
        "Could not open a terminal. Install a supported terminal (x-terminal-emulator, GNOME Terminal, Konsole, XFCE Terminal, or xterm).\n{}",
        failures.join("\n")
    ))
}

/// Open Terminal.app running `shell_command`. The caller supplies an already
/// shell-quoted command; `exec` replaces the shell so the window closes with
/// the command it launched.
#[cfg(target_os = "macos")]
pub fn open_macos_terminal(shell_command: &str) -> Result<(), String> {
    let script = format!(
        "tell application \"Terminal\"\nactivate\ndo script {}\nend tell",
        applescript_quote(&format!("exec {shell_command}"))
    );
    let mut command = Command::new("/usr/bin/osascript");
    command.args(["-e", &script]);
    // osascript exits after the Apple event; report automation permission
    // failures synchronously rather than silently swallowing them.
    let output = command
        .output()
        .map_err(|e| format!("could not open Terminal: {e}"))?;
    if output.status.success() {
        Ok(())
    } else {
        Err(format!(
            "could not open Terminal: {}",
            String::from_utf8_lossy(&output.stderr).trim()
        ))
    }
}

/// Prefer direct argv in Windows Terminal. PowerShell needs its own quoting
/// and a new console only when the Windows Terminal launcher is unavailable.
#[cfg(target_os = "windows")]
pub fn open_windows_terminal(
    program: &std::path::Path,
    args: &[&str],
    fallback: &str,
) -> Result<(), String> {
    use std::os::windows::process::CommandExt;

    if let Ok(launcher) = which::which("wt.exe") {
        let mut command = Command::new(launcher);
        command.args(["new-tab", "--"]).arg(program).args(args);
        // `wt.exe` is a console-subsystem launcher stub: without this flag
        // the release build briefly flashes a console for the stub itself.
        // The real terminal window is opened by the stub and stays visible.
        command.hide_console();
        if spawn_terminal(command).is_ok() {
            return Ok(());
        }
    }
    let mut command = Command::new("powershell.exe");
    command
        .args(["-NoProfile", "-NoExit", "-Command", fallback])
        .creation_flags(0x00000010); // CREATE_NEW_CONSOLE
    spawn_terminal(command)
}
