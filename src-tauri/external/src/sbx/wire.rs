//! Wire types for the JSON payloads printed by `sbx`.
//!
//! These mirror the CLI schema only. Missing or malformed optional fields stay
//! optional here; defaults, errors, and the conversion into Sandy's domain
//! types belong to the application's `sbx` modules. Unknown fields are ignored
//! so a CLI that adds a field does not break existing commands.

use serde::{Deserialize, Deserializer};
use serde_json::Value;

/// One entry from `sbx ls --json`.
#[derive(Debug, Clone, Deserialize)]
pub struct SandboxEntry {
    pub name: String,
    #[serde(default)]
    pub agent: Option<String>,
    #[serde(default)]
    pub status: Option<String>,
    #[serde(default)]
    pub workspaces: Option<Vec<String>>,
}

/// `sbx mcp ls --json`.
///
/// The local CLI wraps registrations in a report with the gateway that serves
/// them. `servers` is an array in the schema but the Go encoder can emit
/// `null` for an empty slice, so both shapes mean "no registered servers".
#[derive(Debug, Clone, Default, Deserialize)]
pub struct McpListReport {
    #[serde(default)]
    pub gateway: Option<McpGateway>,
    #[serde(deserialize_with = "null_as_default")]
    pub servers: Vec<McpServerEntry>,
}

fn null_as_default<'de, D, T>(deserializer: D) -> Result<T, D::Error>
where
    D: Deserializer<'de>,
    T: Deserialize<'de> + Default,
{
    Option::<T>::deserialize(deserializer).map(Option::unwrap_or_default)
}

/// The gateway cell of `sbx mcp ls --json`. Which fields are populated depends
/// on where the gateway runs; ids, names, and the human-readable status are
/// not Sandy-owned values.
#[derive(Debug, Clone, Default, Deserialize)]
pub struct McpGateway {
    #[serde(default)]
    pub name: Option<String>,
    #[serde(default)]
    pub url: Option<String>,
    #[serde(default)]
    pub local: bool,
    #[serde(default)]
    pub operator: Option<String>,
    #[serde(default)]
    pub org: Option<String>,
    #[serde(default)]
    pub decision: Option<String>,
    #[serde(default, rename = "signed_in_as")]
    pub signed_in_as: Option<String>,
}

/// One registered MCP server in [`McpListReport::servers`].
///
/// `transport` and `status` are required by the CLI's own encoder but stay
/// optional here so one renamed or malformed field does not hide the whole
/// list; the application decides what an unknown value means.
#[derive(Debug, Clone, Deserialize)]
pub struct McpServerEntry {
    pub name: String,
    #[serde(default)]
    pub transport: Option<String>,
    #[serde(default)]
    pub status: Option<String>,
    #[serde(default, rename = "type")]
    pub server_type: Option<String>,
    #[serde(default)]
    pub detail: Option<String>,
    #[serde(default)]
    pub next_step: Option<String>,
    #[serde(default)]
    pub gateway: Option<McpGateway>,
}

/// `sbx diagnose --format json`.
#[derive(Debug, Clone, Deserialize)]
pub struct DiagnoseReport {
    pub checks: Vec<DiagnoseCheck>,
}

/// One entry in [`DiagnoseReport::checks`].
#[derive(Debug, Clone, Deserialize)]
pub struct DiagnoseCheck {
    pub name: String,
    pub status: String,
    pub message: String,
    #[serde(default)]
    pub detail: Option<String>,
    #[serde(default)]
    pub hint: Option<String>,
}

/// `sbx daemon status --format json`.
#[derive(Debug, Clone, Deserialize)]
pub struct DaemonStatus {
    pub status: String,
}

/// `sbx secret ls --json`.
///
/// The top level must be an object: a different shape means the payload is not
/// the secret report, and treating it as an empty report would hide every
/// configured secret. Inside a valid object parsing stays permissive because
/// older CLIs may omit arrays, and individual entries keep their fields
/// optional so the application can report exactly which field is missing.
#[derive(Debug, Clone, Default, Deserialize)]
#[serde(try_from = "Value")]
pub struct SecretListReport {
    pub secrets: Vec<SecretEntry>,
    pub custom_secrets: Vec<CustomSecretEntry>,
    pub shadowed_services: Vec<String>,
    pub env_only_count: u64,
}

impl TryFrom<Value> for SecretListReport {
    type Error = String;

    fn try_from(value: Value) -> Result<Self, Self::Error> {
        if !value.is_object() {
            return Err("expected a JSON object".to_string());
        }
        let array = |name: &str| value.get(name).and_then(Value::as_array);
        Ok(Self {
            secrets: array("secrets")
                .map(|entries| entries.iter().cloned().map(SecretEntry::from).collect())
                .unwrap_or_default(),
            custom_secrets: array("custom_secrets")
                .map(|entries| entries.iter().map(CustomSecretEntry::from).collect())
                .unwrap_or_default(),
            shadowed_services: array("shadowed_services")
                .map(|entries| {
                    entries
                        .iter()
                        .filter_map(|entry| entry.as_str().map(str::to_string))
                        .collect()
                })
                .unwrap_or_default(),
            env_only_count: value
                .get("env_only_count")
                .and_then(Value::as_u64)
                .unwrap_or(0),
        })
    }
}

#[derive(Debug, Clone)]
pub struct CustomSecretEntry {
    pub scope: Option<String>,
    pub env: Option<String>,
    pub placeholder: Option<String>,
    pub targets: Vec<String>,
}

impl From<&Value> for CustomSecretEntry {
    fn from(entry: &Value) -> Self {
        let string = |field: &str| entry.get(field).and_then(Value::as_str).map(String::from);
        Self {
            scope: string("scope"),
            env: string("env"),
            placeholder: string("placeholder"),
            targets: entry["targets"]
                .as_array()
                .into_iter()
                .flatten()
                .filter_map(|target| target.as_str().map(String::from))
                .collect(),
        }
    }
}

/// One service secret in [`SecretListReport::secrets`]. Fields are optional so
/// the application can reject a record field by field instead of dropping the
/// rest of the report.
#[derive(Debug, Clone, Default, Deserialize)]
#[serde(from = "Value")]
pub struct SecretEntry {
    pub scope: Option<String>,
    pub secret_type: Option<String>,
    pub name: Option<String>,
    pub secret: Option<String>,
}

impl From<Value> for SecretEntry {
    fn from(value: Value) -> Self {
        let string = |name: &str| value.get(name).and_then(Value::as_str).map(str::to_string);
        Self {
            scope: string("scope"),
            secret_type: string("type"),
            name: string("name"),
            secret: string("secret"),
        }
    }
}

/// `settings get --json` can return a bare value, a record, or a map
/// indexed by the requested key. Keep explicit null distinct from absence.
#[derive(Debug)]
pub struct SettingResponse {
    pub key: Option<String>,
    pub value: Option<Value>,
}

impl SettingResponse {
    pub fn parse(key: &str, text: &str) -> Result<Self, serde_json::Error> {
        let response = serde_json::from_str(text)?;
        Ok(match response {
            Value::Object(mut fields) => Self {
                key: fields.get("key").and_then(Value::as_str).map(String::from),
                value: fields.remove("value").or_else(|| fields.remove(key)),
            },
            value => Self {
                key: None,
                value: Some(value),
            },
        })
    }
}

/// One record from `sbx settings ls --json`.
///
/// Every field is optional because the CLI can report an unreadable setting
/// (for example an administrator-managed key) with an `error` instead of a
/// value; the application supplies the documented defaults.
#[derive(Debug, Clone, Default, Deserialize)]
#[serde(from = "Value")]
pub struct SettingEntry {
    pub key: Option<String>,
    pub setting_type: Option<String>,
    pub description: Option<String>,
    pub default: Option<Value>,
    pub value: Option<Value>,
    pub source: Option<String>,
    pub env_var: Option<String>,
    pub requires_restart: Option<bool>,
    pub options: Option<Vec<String>>,
    pub error: Option<String>,
}

impl From<Value> for SettingEntry {
    fn from(value: Value) -> Self {
        let string = |name: &str| value.get(name).and_then(Value::as_str).map(str::to_string);
        Self {
            key: string("key"),
            setting_type: string("type"),
            description: string("description"),
            // clone (rather than as_* filtering) preserves an explicit null,
            // which the UI shows differently from an absent field.
            default: value.get("default").cloned(),
            value: value.get("value").cloned(),
            source: string("source"),
            env_var: string("env_var"),
            requires_restart: value.get("requires_restart").and_then(Value::as_bool),
            options: value
                .get("options")
                .and_then(Value::as_array)
                .map(|options| {
                    options
                        .iter()
                        .filter_map(|option| option.as_str().map(str::to_string))
                        .collect()
                }),
            error: string("error"),
        }
    }
}

#[cfg(test)]
#[allow(clippy::expect_used)]
mod tests {
    use super::*;
    use serde_json::json;

    fn parse<T: serde::de::DeserializeOwned>(value: Value) -> T {
        serde_json::from_value(value).expect("wire fixture deserializes")
    }

    #[test]
    fn sandbox_entries_keep_optional_fields_optional() {
        let entry: SandboxEntry = parse(json!({"name": "box"}));
        assert_eq!(entry.name, "box");
        assert_eq!(entry.status, None);
        assert_eq!(entry.workspaces, None);
    }

    #[test]
    fn mcp_list_matches_the_cli_report_shape() {
        let report: McpListReport = parse(json!({
            "gateway": {
                "name": "gateways/local",
                "url": "https://gateway.docker.com/local",
                "local": true,
                "operator": "user",
                "org": "acme",
                "decision": "allowed",
                "signed_in_as": "alice"
            },
            "servers": [
                {
                    "name": "notion",
                    "transport": "remote",
                    "status": "ready",
                    "type": "remote",
                    "detail": "OAuth credential available",
                    "next_step": "Load into a sandbox",
                    "gateway": {
                        "name": "gateways/local",
                        "local": true,
                        "signed_in_as": "alice"
                    }
                },
                {"name": "filesystem", "transport": "stdio", "status": "needs auth"}
            ]
        }));
        let gateway = report.gateway.expect("gateway present");
        assert_eq!(gateway.name.as_deref(), Some("gateways/local"));
        assert_eq!(
            gateway.url.as_deref(),
            Some("https://gateway.docker.com/local")
        );
        assert!(gateway.local);
        assert_eq!(gateway.operator.as_deref(), Some("user"));
        assert_eq!(gateway.org.as_deref(), Some("acme"));
        assert_eq!(gateway.decision.as_deref(), Some("allowed"));
        assert_eq!(gateway.signed_in_as.as_deref(), Some("alice"));

        assert_eq!(report.servers.len(), 2);
        let notion = &report.servers[0];
        assert_eq!(notion.name, "notion");
        assert_eq!(notion.transport.as_deref(), Some("remote"));
        assert_eq!(notion.status.as_deref(), Some("ready"));
        assert_eq!(notion.server_type.as_deref(), Some("remote"));
        assert_eq!(notion.detail.as_deref(), Some("OAuth credential available"));
        assert_eq!(notion.next_step.as_deref(), Some("Load into a sandbox"));
        let row_gateway = notion.gateway.as_ref().expect("row gateway present");
        assert_eq!(row_gateway.signed_in_as.as_deref(), Some("alice"));
        assert_eq!(report.servers[1].status.as_deref(), Some("needs auth"));
    }

    #[test]
    fn mcp_list_tolerates_null_servers_and_unknown_fields() {
        let report: McpListReport = parse(json!({
            "gateway": {"name": "gateways/local", "local": true},
            "servers": null,
            "future_field": {"ignored": true}
        }));
        assert!(report.servers.is_empty());
        assert_eq!(
            report.gateway.expect("gateway").name.as_deref(),
            Some("gateways/local")
        );

        assert!(serde_json::from_value::<McpListReport>(json!({})).is_err());
    }

    #[test]
    fn mcp_list_entry_requires_a_name() {
        assert!(
            serde_json::from_value::<McpListReport>(json!({"servers": [{"transport": "stdio"}]}))
                .is_err()
        );
    }

    #[test]
    fn secret_report_requires_a_json_object_at_the_top_level() {
        for payload in ["[]", "null", "42", "\"oops\""] {
            assert!(
                serde_json::from_str::<SecretListReport>(payload).is_err(),
                "{payload} should be rejected"
            );
        }

        let report: SecretListReport = serde_json::from_str("{}").expect("object report");
        assert!(report.secrets.is_empty());
        assert_eq!(report.env_only_count, 0);
    }

    #[test]
    fn secret_report_degrades_missing_and_non_array_fields() {
        let report: SecretListReport = parse(json!({"secrets": "not an array"}));
        assert!(report.secrets.is_empty());
        assert!(report.custom_secrets.is_empty());
        assert_eq!(report.env_only_count, 0);

        let report: SecretListReport = parse(json!({"env_only_count": "8"}));
        assert_eq!(report.env_only_count, 0);
    }

    #[test]
    fn secret_entries_only_keep_string_fields() {
        let report: SecretListReport = parse(json!({
            "secrets": [{"scope": "global", "type": 7, "name": "github"}],
            "shadowed_services": ["oauth", 7, null]
        }));
        assert_eq!(report.secrets.len(), 1);
        assert_eq!(report.secrets[0].scope.as_deref(), Some("global"));
        assert_eq!(report.secrets[0].secret_type, None);
        assert_eq!(report.shadowed_services, ["oauth"]);
    }

    #[test]
    fn setting_entries_preserve_explicit_null_and_filter_options() {
        let entry: SettingEntry = parse(json!({
            "key": "proxy",
            "default": null,
            "options": ["a", 7],
            "requires_restart": "yes"
        }));
        assert_eq!(entry.key.as_deref(), Some("proxy"));
        assert_eq!(entry.default, Some(Value::Null));
        assert_eq!(entry.options, Some(vec!["a".to_string()]));
        assert_eq!(entry.requires_restart, None);
    }

    #[test]
    fn non_object_setting_entries_have_no_key() {
        let entry: SettingEntry = parse(json!("not a record"));
        assert_eq!(entry.key, None);
    }
}
