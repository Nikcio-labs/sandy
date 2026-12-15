//! `SandboxInfo` and parsing of `sbx ls --json` output (JSON only).

use std::time::Duration;

use sandy_external::sbx::{cli, commands, wire};
use serde::Serialize;

use super::cli::run_capture_within;

#[derive(Debug, Serialize, Clone)]
pub struct SandboxInfo {
    pub name: String,
    pub state: String,
    pub agent: String,
    pub workspaces: Vec<String>,
}

impl From<wire::SandboxEntry> for SandboxInfo {
    fn from(entry: wire::SandboxEntry) -> Self {
        Self {
            name: entry.name,
            state: entry.status.unwrap_or_default(),
            agent: entry.agent.unwrap_or_default(),
            workspaces: entry.workspaces.unwrap_or_default(),
        }
    }
}

/// List local sandboxes from `sbx ls --json` (stable, machine-readable).
/// JSON-only: a human-table fallback would guess at CLI table layouts that
/// can change between versions, so an unreadable report is an explicit
/// error pointing at an upgrade instead of a silent misclassification.
pub fn list_sandboxes() -> Result<Vec<SandboxInfo>, String> {
    list_sandboxes_within(cli::READ_DEADLINE)
}

pub(crate) fn list_sandboxes_within(deadline: Duration) -> Result<Vec<SandboxInfo>, String> {
    let command = commands::list_sandboxes();
    let out = run_capture_within(&command.arg_refs(), deadline)?;
    // Tolerate individual bad entries instead of discarding the whole
    // payload: parse as raw values, keep the ones that deserialize.
    let values: Vec<serde_json::Value> = serde_json::from_str(&out)
        .map_err(|e| format!("could not parse sbx ls --json output (the CLI may be too old — please upgrade sbx): {e}"))?;
    let total = values.len();
    let rows: Vec<SandboxInfo> = values
        .into_iter()
        .filter_map(|value| serde_json::from_value::<wire::SandboxEntry>(value).ok())
        .map(SandboxInfo::from)
        .collect();
    // A non-empty payload where nothing deserializes means the CLI renamed
    // its fields, not that there are no sandboxes: reporting an empty list
    // would silently break existence checks downstream (start_sandbox would
    // claim existing sandboxes do not exist), so fail loudly.
    if total > 0 && rows.is_empty() {
        return Err(format!(
            "sbx ls --json returned {total} entries but none matched the expected schema — the CLI may be too old — please upgrade sbx"
        ));
    }
    Ok(rows)
}

#[cfg(test)]
#[allow(clippy::expect_used, clippy::unwrap_used)]
mod tests {
    use super::*;
    use serde_json::json;

    fn map(value: serde_json::Value) -> SandboxInfo {
        serde_json::from_value::<wire::SandboxEntry>(value)
            .expect("sandbox fixture")
            .into()
    }

    #[test]
    fn optional_fields_degrade_to_empty_domain_values() {
        let sandbox = map(json!({"name": "bare"}));
        assert_eq!(sandbox.name, "bare");
        assert_eq!(sandbox.state, "");
        assert_eq!(sandbox.agent, "");
        assert!(sandbox.workspaces.is_empty());
    }

    #[test]
    fn wire_values_are_projected_into_the_domain_shape() {
        let sandbox = map(json!({
            "name": "multi-ws",
            "status": "running",
            "agent": "shell",
            "workspaces": ["/home/me/first", "/home/me/second"],
            "future_field": true
        }));
        assert_eq!(sandbox.name, "multi-ws");
        assert_eq!(sandbox.state, "running");
        assert_eq!(sandbox.agent, "shell");
        assert_eq!(sandbox.workspaces, ["/home/me/first", "/home/me/second"]);
    }
}
