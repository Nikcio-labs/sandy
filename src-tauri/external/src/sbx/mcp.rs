//! `sbx mcp` registration, authorization, and per-sandbox loading.
//!
//! Every method here runs one CLI command and returns parsed CLI data or a
//! message suitable for display. Validation, logging, and mapping into the
//! application's domain types stay in Sandy; the command constructors live in
//! [`super::commands`] for callers that need their own runner.

use std::time::Duration;

use crate::sbx::cli;
use crate::sbx::{commands, wire};
use commands::CommandLine;

// CLI diagnostics may include OAuth URLs or the local process's output.
// Only report fixed guidance, never raw arguments or captured output.
fn run(command: &CommandLine, summary: &str) -> Result<String, String> {
    let captured = cli::capture(&command.arg_refs()).map_err(|error| error.to_string())?;
    finish(captured, summary)
}

fn run_within(command: &CommandLine, summary: &str, deadline: Duration) -> Result<String, String> {
    let captured =
        cli::capture_within(&command.arg_refs(), deadline).map_err(|error| error.to_string())?;
    finish(captured, summary)
}

fn finish(captured: cli::Captured, summary: &str) -> Result<String, String> {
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

/// Read the host's MCP registrations.
pub fn list() -> Result<Vec<wire::McpServerEntry>, String> {
    let command = commands::mcp_list();
    let output = run_within(&command, "mcp ls --json", cli::READ_DEADLINE)?;
    parse_list(&output)
}

/// Read one host MCP registration's metadata via `sbx mcp inspect <name> --json`.
pub fn inspect_server(name: &str) -> Result<wire::McpServerInspect, String> {
    let command = commands::mcp_inspect(name);
    let output = run_within(
        &command,
        &format!("mcp inspect {name} --json"),
        cli::READ_DEADLINE,
    )?;
    serde_json::from_str(&output).map_err(|_| {
        "Unexpected sbx mcp inspect --json output. Update Docker Sandboxes and try again.".into()
    })
}

/// Parse `sbx mcp ls --json`. A wrong-shaped report is an explicit error: a
/// silent empty list would make the UI claim that every registration vanished.
pub fn parse_list(output: &str) -> Result<Vec<wire::McpServerEntry>, String> {
    const INVALID: &str =
        "Unexpected sbx mcp ls --json output. Expected a list of named MCP servers.";
    let payload: serde_json::Value = serde_json::from_str(output).map_err(|_| INVALID)?;
    // The local CLI can emit rows directly (including [] before the first
    // registration). Also accept reports with a separate gateway and servers.
    let rows = match payload {
        serde_json::Value::Array(rows) => rows,
        serde_json::Value::Object(mut report) => match report.remove("servers") {
            Some(serde_json::Value::Array(rows)) => rows,
            Some(serde_json::Value::Null) => Vec::new(),
            _ => return Err(INVALID.into()),
        },
        _ => return Err(INVALID.into()),
    };
    rows.into_iter()
        .map(|row| {
            // Serde also accepts positional arrays for structs; these are not CLI
            // registrations and cannot be used for the duplicate-name check.
            if !row.is_object() {
                return Err(INVALID.into());
            }
            let entry: wire::McpServerEntry = serde_json::from_value(row).map_err(|_| INVALID)?;
            if entry.name.trim().is_empty() {
                return Err(INVALID.into());
            }
            Ok(entry)
        })
        .collect()
}

pub fn create_secret(name: &str, key: &str, value: &str) -> Result<(), String> {
    let command = commands::mcp_secret_create(name, key);
    if cli::capture_stdin(&command.arg_refs(), &format!("{value}\n"))
        .is_ok_and(|result| result.status.success())
    {
        Ok(())
    } else {
        Err(format!(
            "Couldn’t save mcp:{name}:{key}. Check the host secret store or choose another server name. Existing secrets are not overwritten."
        ))
    }
}

pub fn remove_secret(name: &str, key: &str) -> Result<(), String> {
    run(&commands::mcp_secret_remove(name, key), "secret rm").map(|_| ())
}

pub fn add_url(
    name: &str,
    url: &str,
    remote: Option<&commands::McpRemote<'_>>,
) -> Result<(), String> {
    let command = commands::mcp_add_url(name, url, remote);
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

/// Read the MCP gateway state of one sandbox. Warnings about unrelated parts
/// of the summary stay on stderr; only the JSON contract reaches the caller.
pub fn inspect_sandbox(sandbox: &str) -> Result<wire::SandboxSummary, String> {
    inspect_sandbox_within(sandbox, cli::READ_DEADLINE)
}

/// Like [`inspect_sandbox`], bounded by a caller-supplied remaining deadline.
pub fn inspect_sandbox_within(
    sandbox: &str,
    deadline: Duration,
) -> Result<wire::SandboxSummary, String> {
    let command = commands::sandbox_inspect(sandbox);
    let output = run_within(&command, &format!("inspect {sandbox} --json"), deadline)?;
    serde_json::from_str(&output).map_err(|_| {
        "Unexpected sbx inspect --json output. Update Docker Sandboxes and try again.".into()
    })
}

#[cfg(test)]
#[allow(clippy::unwrap_used, clippy::expect_used, clippy::panic)]
mod tests {
    use super::{failure, parse_list};
    use crate::sbx::{commands, wire};

    #[test]
    fn accepts_gateway_report() {
        let rows = parse_list(
            r#"{
                "gateway": {"name": "gateways/local", "local": true},
                "servers": [{"name": "notion", "transport": "remote", "status": "ready"}]
            }"#,
        )
        .expect("report fixture");
        assert_eq!(rows.len(), 1);
        assert_eq!(rows[0].name, "notion");
        assert_eq!(rows[0].transport.as_deref(), Some("remote"));
        assert_eq!(rows[0].status.as_deref(), Some("ready"));
    }

    #[test]
    fn empty_cli_array_allows_first_registration() {
        assert!(parse_list("[]\n").unwrap().is_empty());
        assert!(parse_list(r#"{"servers":null}"#).unwrap().is_empty());
    }

    #[test]
    fn reads_remote_and_local_rows_without_depending_on_gateway_metadata() {
        let rows = parse_list(
            r#"[
            {"name":"notion","transport":"remote http","status":"needs-auth","type":"remote",
             "next_step":"sbx mcp auth notion",
             "gateway":{"name":"LOCAL","local":true,"operator":"managed by you","decision":"local","signed_in_as":"example"}},
            {"name":"tools","transport":"local stdio","status":"ready","type":"local",
             "gateway":{"name":"LOCAL","local":true,"operator":"managed by you","decision":"local","signed_in_as":"example"}}
        ]"#,
        )
        .unwrap();
        assert_eq!(rows.len(), 2);
        assert_eq!(rows[0].name, "notion");
        assert_eq!(rows[0].transport.as_deref(), Some("remote http"));
        assert_eq!(rows[0].status.as_deref(), Some("needs-auth"));
        assert_eq!(rows[1].name, "tools");
        assert_eq!(rows[1].transport.as_deref(), Some("local stdio"));
    }

    #[test]
    fn malformed_lists_cannot_masquerade_as_empty_or_echo_payloads() {
        for invalid in [
            "",
            "null",
            "{}",
            "[null]",
            r#"[["tools"]]"#,
            r#"{"servers":false}"#,
            r#"[{"name":"valid"},{"detail":"sensitive"}]"#,
            r#"[{"name":" "}]"#,
        ] {
            let error = parse_list(invalid).unwrap_err();
            assert!(!error.contains("sensitive"));
            assert!(!error.contains("upgrade"));
        }
    }

    #[test]
    fn sandbox_summary_exposes_mcp_attachment_fields() {
        let summary: wire::SandboxSummary = serde_json::from_str(
            r#"{"name":"web","mcp_gateway":true,"mcp_mode":"static",
                "mcp_servers":[{"name":"notion","status":"ready"}],"future":1}"#,
        )
        .unwrap();
        assert_eq!(summary.mcp_gateway, Some(true));
        assert_eq!(summary.mcp_mode.as_deref(), Some("static"));
        assert_eq!(summary.mcp_servers.unwrap().len(), 1);

        let old: wire::SandboxSummary = serde_json::from_str(r#"{"name":"web"}"#).unwrap();
        assert!(old.mcp_mode.is_none() && old.mcp_servers.is_none());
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
