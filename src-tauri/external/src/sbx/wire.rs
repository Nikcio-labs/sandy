//! Wire types for the JSON payloads printed by `sbx`.
//!
//! These mirror the CLI schema only. Missing or malformed optional fields stay optional here; defaults, errors, and the conversion into Sandy's domain types belong to the application's `sbx` modules. Unknown fields are ignored so a CLI that adds a field does not break existing commands.

use serde::Deserialize;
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

/// One `sbx mcp ls --json` row. Only consume fields used for display and selection; gateway metadata and diagnostics can vary by CLI version.
#[derive(Debug, Clone, Deserialize)]
pub struct McpServerEntry {
    pub name: String,
    #[serde(default)]
    pub transport: Option<String>,
    #[serde(default)]
    pub status: Option<String>,
    #[serde(default, rename = "type")]
    pub server_type: Option<String>,
}

/// `sbx mcp inspect <name> --json` fields used for identifying a saved server.
#[derive(Debug, Clone, Default, Deserialize)]
pub struct McpServerInspect {
    #[serde(default)]
    pub url: Option<String>,
    #[serde(default)]
    pub registry_url: Option<String>,
    #[serde(default)]
    pub image: Option<String>,
    #[serde(default)]
    pub command: Option<Vec<String>>,
}

/// `sbx inspect <sandbox> --json` fields used here. The CLI omits empty optional fields, and reports `-` for MCP information it cannot read.
#[derive(Debug, Clone, Default, Deserialize)]
pub struct SandboxSummary {
    #[serde(default)]
    pub mcp_gateway: Option<bool>,
    #[serde(default)]
    pub mcp_mode: Option<String>,
    #[serde(default)]
    pub mcp_servers: Option<Vec<Value>>,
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
/// The top level must be an object: a different shape means the payload is not the secret report, and treating it as an empty report would hide every configured secret. Inside a valid object parsing stays permissive because older CLIs may omit arrays, and individual entries keep their fields optional so the application can report exactly which field is missing.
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

/// One service secret in [`SecretListReport::secrets`]. Fields are optional so the application can reject a record field by field instead of dropping the rest of the report.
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

/// `settings get --json` can return a bare value, a record, or a map indexed by the requested key. Keep explicit null distinct from absence.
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
/// Every field is optional because the CLI can report an unreadable setting (for example an administrator-managed key) with an `error` instead of a value; the application supplies the documented defaults.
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
            // clone (rather than as_* filtering) preserves an explicit null, which the UI shows differently from an absent field.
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

/// One published port entry from `sbx port ls <name> --json`.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct PublishedPortEntry {
    pub host_ip: Option<String>,
    pub host_port: Option<u16>,
    pub sandbox_port: u16,
    pub protocol: Option<String>,
    pub active: Option<bool>,
    pub state: Option<String>,
}

// Separate alias fields allow fallback past explicit `null` without triggering serde's duplicate-field error.
#[derive(Deserialize)]
struct RawPortEntry {
    sandbox_port: Option<u16>,
    #[serde(rename = "sandboxPort")]
    sandbox_port_camel: Option<u16>,
    container_port: Option<u16>,
    host_ip: Option<String>,
    #[serde(rename = "hostIp")]
    host_ip_camel: Option<String>,
    address: Option<String>,
    host_port: Option<u16>,
    #[serde(rename = "hostPort")]
    host_port_camel: Option<u16>,
    protocol: Option<String>,
    active: Option<bool>,
    inactive: Option<bool>,
    state: Option<String>,
}

#[derive(Deserialize)]
struct PortsWrapper {
    ports: Option<Vec<RawPortEntry>>,
    published: Option<Vec<RawPortEntry>>,
}

fn non_empty_str(candidates: impl IntoIterator<Item = Option<String>>) -> Option<String> {
    candidates
        .into_iter()
        .flatten()
        .map(|s| s.trim().to_string())
        .find(|s| !s.is_empty())
}

fn validate_port_entry(raw: RawPortEntry) -> Result<PublishedPortEntry, String> {
    let sandbox_candidates = [raw.sandbox_port, raw.sandbox_port_camel, raw.container_port];
    if sandbox_candidates.contains(&Some(0)) {
        return Err("sandbox_port must be between 1 and 65535.".into());
    }
    let sandbox_port = sandbox_candidates
        .into_iter()
        .flatten()
        .next()
        .ok_or_else(|| "missing sandbox_port.".to_string())?;
    let host_port = [raw.host_port, raw.host_port_camel]
        .into_iter()
        .flatten()
        .find(|&p| p > 0);
    let state = non_empty_str([raw.state]);
    let active =
        raw.active
            .or_else(|| raw.inactive.map(|v| !v))
            .or_else(|| match state.as_deref() {
                Some(s) if s.eq_ignore_ascii_case("active") => Some(true),
                Some(s) if s.eq_ignore_ascii_case("inactive") => Some(false),
                _ => None,
            });
    Ok(PublishedPortEntry {
        host_ip: non_empty_str([raw.host_ip, raw.host_ip_camel, raw.address]),
        host_port,
        sandbox_port,
        protocol: non_empty_str([raw.protocol]),
        active,
        state,
    })
}

pub fn parse_published_ports(raw: &str) -> Result<Vec<PublishedPortEntry>, String> {
    let trimmed = raw.trim();
    if trimmed.is_empty() || trimmed == "null" {
        return Ok(Vec::new());
    }
    let items = if trimmed.starts_with('[') {
        serde_json::from_str::<Vec<RawPortEntry>>(trimmed)
            .map_err(|e| format!("Invalid port list: {e}"))?
    } else {
        let wrapper: PortsWrapper =
            serde_json::from_str(trimmed).map_err(|e| format!("Invalid port list: {e}"))?;
        wrapper
            .ports
            .or(wrapper.published)
            .ok_or_else(|| "Unexpected port list format.".to_string())?
    };
    items
        .into_iter()
        .enumerate()
        .map(|(i, item)| {
            validate_port_entry(item)
                .map_err(|e| format!("Invalid published port entry {}: {e}", i + 1))
        })
        .collect()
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
    fn mcp_entry_requires_a_name_but_allows_missing_status() {
        let entry: McpServerEntry = parse(json!({"name":"tools","type":"stdio"}));
        assert_eq!(entry.server_type.as_deref(), Some("stdio"));
        assert_eq!(entry.status, None);
        assert!(serde_json::from_value::<McpServerEntry>(json!({"transport":"stdio"})).is_err());
    }

    #[test]
    fn mcp_inspect_tolerates_remote_local_and_manifest_shapes() {
        let remote: McpServerInspect = parse(json!({
            "name": "linear",
            "type": "remote",
            "url": "https://mcp.linear.app/mcp",
            "requires_oauth": true
        }));
        assert_eq!(remote.url.as_deref(), Some("https://mcp.linear.app/mcp"));
        assert!(remote.command.is_none());

        let local: McpServerInspect = parse(json!({
            "name": "playwright",
            "type": "local",
            "command": ["npx", "-y", "@playwright/mcp@latest"]
        }));
        assert_eq!(
            local.command.as_deref(),
            Some(
                [
                    "npx".to_string(),
                    "-y".to_string(),
                    "@playwright/mcp@latest".to_string()
                ]
                .as_slice()
            )
        );

        let manifest: McpServerInspect = parse(json!({
            "name": "docker",
            "type": "local",
            "image": "docker.io/dockersamples/mcp-docker-release-information:0.3.0",
            "registry_url": "https://registry.modelcontextprotocol.io/v0.1/servers/example"
        }));
        assert_eq!(
            manifest.registry_url.as_deref(),
            Some("https://registry.modelcontextprotocol.io/v0.1/servers/example")
        );
        assert!(manifest.image.is_some());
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

    #[test]
    fn parses_published_ports_aliases_nulls_and_wrappers() {
        for empty in ["", "null", "[]"] {
            assert!(parse_published_ports(empty).expect("empty").is_empty());
        }
        let array = parse_published_ports(
            r#"[{"host_ip":"127.0.0.1","host_port":3000,"sandbox_port":8080,"protocol":"tcp4","active":true}]"#,
        )
        .expect("array");
        assert_eq!(
            array,
            [PublishedPortEntry {
                host_ip: Some("127.0.0.1".into()),
                host_port: Some(3000),
                sandbox_port: 8080,
                protocol: Some("tcp4".into()),
                active: Some(true),
                state: None,
            }]
        );

        let wrapped = parse_published_ports(
            r#"{"ports":[{"hostIp":"::1","hostPort":0,"sandboxPort":9000,"protocol":"tcp6","state":"inactive"}]}"#,
        )
        .expect("wrapped");
        assert_eq!(wrapped[0].host_port, None);
        assert_eq!(wrapped[0].active, Some(false));
        assert_eq!(wrapped[0].state.as_deref(), Some("inactive"));

        let fallback = parse_published_ports(
            r#"{"ports":null,"published":[{"sandbox_port":null,"sandboxPort":9000,"host_port":0,"hostPort":4000,"host_ip":null,"address":" [::1] ","inactive":true}]}"#,
        )
        .expect("fallback");
        assert_eq!(fallback[0].sandbox_port, 9000);
        assert_eq!(fallback[0].host_port, Some(4000));
        assert_eq!(fallback[0].host_ip.as_deref(), Some("[::1]"));
        assert_eq!(fallback[0].active, Some(false));

        let active_from_state =
            parse_published_ports(r#"[{"container_port":5173,"active":null,"state":"active"}]"#)
                .expect("state active");
        assert_eq!(active_from_state[0].active, Some(true));
        assert_eq!(active_from_state[0].host_port, None);
    }

    #[test]
    fn published_ports_reject_invalid_fields_and_wrappers() {
        for invalid in [
            r#"[{"host_port":70000,"sandbox_port":8080}]"#,
            r#"[{"sandbox_port":"8080"}]"#,
            r#"[{"sandbox_port":70000}]"#,
            r#"[{"sandbox_port":0}]"#,
            r#"[{"sandbox_port":null}]"#,
            r#"[{}]"#,
            r#"[null]"#,
            r#"[{"sandbox_port":8080,"host_port":"3000"}]"#,
            r#"[{"sandbox_port":8080,"host_port":-1}]"#,
            r#"[{"sandbox_port":8080,"host_ip":7}]"#,
            r#"[{"sandbox_port":8080,"active":"yes"}]"#,
            r#"{"ports":false}"#,
            r#"{}"#,
        ] {
            assert!(
                parse_published_ports(invalid).is_err(),
                "{invalid} should be rejected"
            );
        }
    }
}
