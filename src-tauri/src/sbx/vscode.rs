//! Opening a running sandbox directly in VS Code over Remote – SSH.

use super::cli::run_capture_read;
use super::lifecycle::{connection_info, validate_sandbox_name};
use super::listing::list_sandboxes;
use sandy_external::sbx::commands;

pub fn open_vscode(name: &str) -> Result<(), String> {
    validate_sandbox_name(name)?;
    let running = list_sandboxes()?.iter().any(|row| {
        row.name == name
            && row
                .state
                .trim_start_matches(['•', '○'])
                .trim()
                .eq_ignore_ascii_case("running")
    });
    if !running {
        return Err(format!("Start {name} on the dashboard before connecting."));
    }
    let workspace = run_capture_read(&commands::workspace_directory(name).arg_refs())?;
    sandy_external::vscode::open_remote(&connection_info(name)?.host, &workspace)
}
