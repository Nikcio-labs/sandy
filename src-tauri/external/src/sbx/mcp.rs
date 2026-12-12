//! `sbx mcp` registration, authorization, and per-sandbox loading.
//!
//! Every method here runs one CLI command and returns parsed CLI data or a
//! message suitable for display. Validation, logging, and mapping into the
//! application's domain types stay in Sandy; the command constructors live in
//! [`super::commands`] for callers that need their own runner.

use crate::sbx::cli;
use crate::sbx::{commands, wire};
use commands::CommandLine;

// CLI diagnostics may include OAuth URLs or the local process's output.
// Only report fixed guidance, never raw arguments or captured output.
fn run(command: &CommandLine, summary: &str) -> Result<String, String> {
    let captured = cli::capture(&command.arg_refs()).map_err(|error| error.to_string())?;
    if captured.status.success() {
        return Ok(captured.stdout.trim().to_string());
    }
    Err(failure(
        summary,
        captured.status.code().unwrap_or(-1),
        &captured.stderr,
    ))
}

fn failure(summary: &str, exit: i32, stderr: &str) -> String {
    let hint = if stderr.contains("sbx login") {
        "Sign in to Docker Sandboxes and try again."
    } else if stderr.contains("unknown command") || stderr.contains("unknown flag") {
        "Update Docker Sandboxes to a version with MCP gateway support."
    } else {
        "Check the server configuration and the Docker Sandboxes daemon."
    };
    format!(
        "{} {summary} failed (exit {exit}). {hint}",
        cli::SBX_COMMAND
    )
}

/// Read the host's MCP registrations and the gateway that serves them.
pub fn list() -> Result<wire::McpListReport, String> {
    let command = commands::mcp_list();
    let output = run(&command, "mcp ls --json")?;
    parse_list(&output)
}

/// Parse `sbx mcp ls --json`. A wrong-shaped report is an explicit error: a
/// silent empty list would make the UI claim that every registration vanished.
pub fn parse_list(output: &str) -> Result<wire::McpListReport, String> {
    serde_json::from_str(output).map_err(|_| {
        "could not read sbx mcp ls --json output (the CLI may be too old — please upgrade sbx)"
            .into()
    })
}

/// Register a remote endpoint or, with `local`, a registry/manifest URL that
/// resolves to a locally run server. `skip_auth` only applies to OAuth-backed
/// remote endpoints; `client_id` names a pre-registered OAuth client.
pub fn add_url(
    name: &str,
    url: &str,
    local: bool,
    skip_auth: bool,
    client_id: Option<&str>,
) -> Result<(), String> {
    let command = commands::mcp_add_url(name, url, local, skip_auth, client_id);
    run(&command, &format!("mcp add {name}")).map(|_| ())
}

/// Register a local stdio command. The command and its arguments are not
/// repeated in a failure message, and the CLI's stderr is withheld because it
/// can include the child process's output.
pub fn add_command(
    name: &str,
    executable: &str,
    args: &[String],
    dir: Option<&str>,
) -> Result<(), String> {
    let command = commands::mcp_add_command(name, executable, args, dir);
    run(&command, &format!("mcp add {name}")).map(|_| ())
}

/// Remove one host registration. `--force` skips the CLI confirmation, which
/// cannot run here; the application has already asked the user.
pub fn remove(name: &str) -> Result<(), String> {
    let command = commands::mcp_remove(name);
    run(&command, &format!("mcp rm {name}")).map(|_| ())
}

/// Run OAuth for one registered server. The browser and callback are handled
/// by the CLI, so this call can outlive the usual command timeout.
pub fn authorize(name: &str) -> Result<(), String> {
    let command = commands::mcp_auth(name);
    run(&command, &format!("mcp auth {name}")).map(|_| ())
}

/// Attach a registration to a running sandbox. The CLI's stderr is withheld
/// because loading a local command starts it and can surface its output.
pub fn load(name: &str, sandbox: &str) -> Result<(), String> {
    let command = commands::mcp_load(name, sandbox);
    run(&command, &format!("mcp load {name} --sandbox {sandbox}")).map(|_| ())
}

/// Detach a registration from a running sandbox without removing it.
pub fn unload(name: &str, sandbox: &str) -> Result<(), String> {
    let command = commands::mcp_unload(name, sandbox);
    run(&command, &format!("mcp unload {name} --sandbox {sandbox}")).map(|_| ())
}

#[cfg(test)]
#[allow(clippy::unwrap_used, clippy::expect_used, clippy::panic)]
mod tests {
    use super::{failure, parse_list};
    use crate::sbx::commands;
    use crate::sbx::wire;

    #[test]
    fn parsed_list_is_the_cli_report_not_an_array() {
        let report: wire::McpListReport = parse_list(
            r#"{
                "gateway": {"name": "gateways/local", "local": true},
                "servers": [{"name": "notion", "transport": "remote", "status": "ready"}]
            }"#,
        )
        .expect("report fixture");
        assert_eq!(report.servers.len(), 1);
        assert_eq!(report.servers[0].name, "notion");
        assert_eq!(report.servers[0].transport.as_deref(), Some("remote"));
        assert_eq!(report.servers[0].status.as_deref(), Some("ready"));
    }

    #[test]
    fn an_array_is_not_a_list_report() {
        let error = parse_list("[]").expect_err("array should be rejected");
        assert!(error.contains("could not read sbx mcp ls --json output"));
        assert!(error.contains("upgrade sbx"));
    }

    #[test]
    fn local_arguments_are_the_manual_csv_value() {
        let command = commands::mcp_add_command(
            "postgres",
            "docker",
            &[
                "run".to_string(),
                "-i".to_string(),
                "--rm".to_string(),
                "mcp/postgres".to_string(),
            ],
            None,
        );
        assert_eq!(
            command.arg_refs(),
            [
                "mcp",
                "add",
                "postgres",
                "--command",
                "docker",
                "--args",
                "run,-i,--rm,mcp/postgres"
            ]
        );
    }

    #[test]
    fn failures_can_withhold_child_process_stderr() {
        let safe = failure("mcp add local", 7, "server secret: hunter2");
        assert!(safe.contains("failed (exit 7)"));
        assert!(!safe.contains("hunter2"));
        let login = failure("mcp ls", 1, "run sbx login: hunter2");
        assert!(login.contains("Sign in"));
        assert!(!login.contains("hunter2"));
    }
}
