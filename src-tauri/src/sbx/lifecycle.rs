//! Sandbox lifecycle operations: start/stop/restart/remove, SSH connection
//! info, and the shared sandbox-name validation.

use sandy_external::sbx::commands;
use serde::Serialize;

use super::cli::{run_capture, run_capture_lines};
use super::listing::list_sandboxes;

/// Names that reach `sbx` as positional operands must remain safe argv
/// elements, SSH hosts, and terminal titles. In particular, flags, control
/// characters and shell syntax are never names.
pub(crate) fn validate_cli_operand(name: &str, what: &str) -> Result<(), String> {
    if !name
        .as_bytes()
        .first()
        .is_some_and(u8::is_ascii_alphanumeric)
        || !name
            .bytes()
            .all(|c| c.is_ascii_alphanumeric() || matches!(c, b'-' | b'_' | b'.'))
    {
        return Err(format!(
            "Invalid {what}: start with a letter or digit and use only letters, digits, '.', '_' and '-'."
        ));
    }
    Ok(())
}

/// Sandbox names become CLI operands, SSH hosts, and terminal titles.
pub(crate) fn validate_sandbox_name(name: &str) -> Result<(), String> {
    validate_cli_operand(name, "sandbox name")
}

/// Resume an existing sandbox with its saved agent, kit and workspace data.
/// sbx has no `start` command. Do not supply an agent or workspace to `run`.
pub fn start_sandbox(name: &str) -> Result<String, String> {
    start_sandbox_streaming(name, &mut |_| {})
}

/// Like [`start_sandbox`], but forwards each CLI output line while it runs so a
/// launch can show startup progress and diagnostics.
pub(crate) fn start_sandbox_streaming(
    name: &str,
    line: &mut dyn FnMut(&str),
) -> Result<String, String> {
    validate_sandbox_name(name)?;
    if !list_sandboxes()?.iter().any(|s| s.name == name) {
        return Err(format!("Local sandbox {name} does not exist"));
    }
    let command = commands::sandbox_start(name);
    run_capture_lines(&command.arg_refs(), line)
}

pub fn stop_sandbox(name: &str) -> Result<String, String> {
    validate_sandbox_name(name)?;
    let command = commands::sandbox_stop(name);
    run_capture(&command.arg_refs())
}

pub fn restart_sandbox(name: &str) -> Result<String, String> {
    validate_sandbox_name(name)?;
    stop_sandbox(name)?;
    start_sandbox(name)
        .map_err(|e| format!("Sandbox {name} was stopped but could not be started:\n{e}"))
}

/// Delete a sandbox and its internal files. `--force` skips the CLI's own
/// confirmation prompt, which cannot run here: sbx is invoked without a
/// terminal, and the app's confirm dialog has already asked the user.
pub fn remove_sandbox(name: &str) -> Result<String, String> {
    validate_sandbox_name(name)?;
    let command = commands::sandbox_remove(name);
    run_capture(&command.arg_refs())
}

#[derive(Debug, Serialize, Clone)]
pub struct ConnectionInfo {
    pub host: String,
    pub user: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub port: Option<u16>,
    pub command: String,
}

/// SSH is proxied over the daemon's local socket/named pipe, not TCP port 22.
/// `_default_user_` lets the image choose its user (not the host's username).
/// The host alias requires `sbx setup ssh`; connecting also resumes a stopped
/// sandbox. See https://docs.docker.com/ai/sandboxes/integrations/.
pub fn connection_info(name: &str) -> Result<ConnectionInfo, String> {
    validate_sandbox_name(name)?;
    let host = format!("{name}.sbx");
    Ok(ConnectionInfo {
        command: format!("ssh {host}"),
        host,
        user: "_default_user_".to_string(),
        port: None,
    })
}
