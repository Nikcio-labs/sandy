//! Integration with the `sbx` CLI (Docker Sandboxes).
//!
//! Sandy shells out to `sbx` for everything: installation checks, settings, SSH setup, login, and listing local sandboxes. The submodules own one concern each:
//!
//! - [`cli`]: locating the executable and running commands
//! - [`status`]: daemon, authentication, and settings checks (with short
//!   reuse of a confirmed daemon probe so one status read spawns one probe)
//! - [`lifecycle`]: start/stop/restart/remove and connection info
//! - [`listing`]: parsing `sbx ls` output
//! - [`secrets`]: listing and storing `sbx secret` credentials
//! - [`terminal`]: opening an interactive terminal into a sandbox
//! - [`vscode`]: opening a running sandbox directly in VS Code over Remote – SSH
//! - [`install`]: installing the CLI per platform

mod cli;
mod install;
mod lifecycle;
mod listing;
mod secrets;
mod settings;
mod status;
mod terminal;
mod vscode;

#[cfg(test)]
#[allow(unsafe_code)]
pub(crate) mod test_env;

#[cfg(test)]
#[allow(clippy::unwrap_used, clippy::expect_used, clippy::panic)]
mod tests;

pub(crate) use cli::run_capture_stdin;
pub use cli::{is_sbx_installed, run_capture, run_capture_lines, run_capture_read, setup_ssh};
pub use install::open_installer_terminal;
pub(crate) use lifecycle::start_sandbox_streaming;
pub use lifecycle::{
    ConnectionInfo, connection_info, remove_sandbox, restart_sandbox, start_sandbox, stop_sandbox,
};
pub(crate) use lifecycle::{validate_cli_operand, validate_sandbox_name};
pub(crate) use listing::list_sandboxes_within;
pub use listing::{SandboxInfo, list_sandboxes};
pub(crate) use secrets::validate_secret_name;
pub use secrets::{SecretList, list_secrets, remove_secret, set_secret};
pub use settings::{SettingRecord, list_settings, set_setting, unset_setting};
pub use status::{CheckExplanation, restart_daemon, run_login};
pub(crate) use status::{diagnose_setup_checks_until, get_setting_until};
pub use terminal::open_terminal;
pub use vscode::open_vscode;
