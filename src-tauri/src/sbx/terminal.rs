//! Opening a native interactive terminal attached to a sandbox.

use super::cli::sbx_executable;
use super::lifecycle::validate_sandbox_name;
#[cfg(any(target_os = "linux", target_os = "macos", target_os = "windows"))]
use sandy_external::sbx::commands;

#[cfg(test)]
pub(crate) use sandy_external::sbx::terminal::{applescript_quote, powershell_quote, shell_quote};

/// Open a native interactive terminal, using the absolute CLI path so GUI
/// applications on macOS/Windows need not share Sandy's PATH. `sbx exec`
/// resumes stopped sandboxes and does not require SSH setup.
pub fn open_terminal(name: &str) -> Result<(), String> {
    validate_sandbox_name(name)?;
    let executable = sbx_executable()?;
    #[cfg(target_os = "linux")]
    {
        let args = commands::interactive_exec(name, "/bin/bash");
        sandy_external::sbx::terminal::open_linux_terminal(&executable, &args.arg_refs())
    }
    #[cfg(target_os = "macos")]
    {
        use sandy_external::sbx::terminal::shell_quote;

        let executable = executable.to_str().ok_or("sbx path is not valid UTF-8")?;
        let args = commands::interactive_exec(name, "/bin/bash");
        let shell_command = std::iter::once(executable)
            .chain(args.arg_refs())
            .map(shell_quote)
            .collect::<Vec<_>>()
            .join(" ");
        sandy_external::sbx::terminal::open_macos_terminal(&shell_command)
    }
    #[cfg(target_os = "windows")]
    {
        use sandy_external::sbx::terminal::powershell_quote;

        let args = commands::interactive_exec(name, "/bin/bash");
        let executable = executable.to_str().ok_or("sbx path is not valid UTF-8")?;
        let script = format!(
            "& {}",
            std::iter::once(executable)
                .chain(args.arg_refs())
                .map(powershell_quote)
                .collect::<Vec<_>>()
                .join(" ")
        );
        sandy_external::sbx::terminal::open_windows_terminal(
            std::path::Path::new(executable),
            &args.arg_refs(),
            &script,
        )
    }
    #[cfg(not(any(target_os = "linux", target_os = "macos", target_os = "windows")))]
    {
        let _ = executable;
        Err("Opening a terminal is not supported on this platform".to_string())
    }
}
