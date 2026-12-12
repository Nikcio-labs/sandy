//! `sbx env` file format and interpolation rules.

use std::collections::BTreeMap;

use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Environment {
    pub schema_version: String,
    pub name: String,
    pub agent: String,
    /// Omitted for mountless sandboxes: no host directory is bound into the
    /// sandbox, isolating it from the host file system.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub workspace: Option<Workspace>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub kits: Vec<KitEntry>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub lifecycle: Option<Lifecycle>,
}

impl Environment {
    pub fn from_yaml(content: &str) -> Result<Self, serde_yaml_ng::Error> {
        serde_yaml_ng::from_str(content)
    }

    pub fn to_yaml(&self) -> Result<String, serde_yaml_ng::Error> {
        serde_yaml_ng::to_string(self)
    }

    /// The `agent:` field with the interpolation escape removed; every field
    /// sbx re-parses round-trips through `escape`/`unescape` (see
    /// `Workspace::path` and `KitEntry::arguments`).
    pub fn agent_name(&self) -> String {
        unescape(&self.agent)
    }

    /// Registered MCP servers loaded by the `postCreate` hooks Sandy writes.
    pub fn mcp_servers(&self) -> Vec<String> {
        let prefix = "sbx mcp load \"";
        let suffix = "\" --sandbox \"$SBX_SANDBOX_NAME\"";
        self.lifecycle
            .iter()
            .flat_map(|lifecycle| &lifecycle.post_create)
            .filter_map(|command| {
                command
                    .command
                    .strip_prefix(prefix)
                    .and_then(|rest| rest.strip_suffix(suffix))
            })
            .map(str::to_string)
            .collect()
    }
}

/// Docker's lifecycle extension point. `postCreate` runs on the host after a
/// new sandbox exists and is skipped when attaching to an existing one.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Lifecycle {
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub post_create: Vec<LifecycleCommand>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct LifecycleCommand {
    pub name: String,
    pub command: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub timeout: Option<String>,
}

/// The hooks that attach registered servers to a newly created sandbox. The
/// CLI substitutes its resolved `--name` into `$SBX_SANDBOX_NAME`.
pub fn mcp_lifecycle(servers: &[String]) -> Option<Lifecycle> {
    (!servers.is_empty()).then(|| Lifecycle {
        post_create: servers
            .iter()
            .map(|server| LifecycleCommand {
                name: "Load MCP server tools".to_string(),
                command: format!("sbx mcp load \"{server}\" --sandbox \"$SBX_SANDBOX_NAME\""),
                timeout: Some("3m".to_string()),
            })
            .collect(),
    })
}

/// Patch the document rather than reserializing the known fields: users may
/// have added other settings, including extra keys on a workspace object.
pub fn rewrite_yaml(content: &str, name: &str, workspace: Option<&str>) -> Result<String, String> {
    use serde_yaml_ng::Value;
    let mut document: Value = serde_yaml_ng::from_str(content).map_err(|e| e.to_string())?;
    let fields = document
        .as_mapping_mut()
        .ok_or("Environment file is not a mapping")?;
    fields.insert("name".into(), name.into());
    if let Some(path) = workspace {
        let value = Value::String(escape(path));
        if let Some(Value::Mapping(object)) = fields.get_mut("workspace") {
            object.insert("path".into(), value);
        } else {
            fields.insert("workspace".into(), value);
        }
    } else {
        fields.remove("workspace");
    }
    serde_yaml_ng::to_string(&document).map_err(|e| e.to_string())
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(untagged)]
pub enum Workspace {
    Path(String),
    Object {
        path: String,
        #[serde(default)]
        clone: bool,
    },
}

impl Workspace {
    pub fn path(&self) -> String {
        unescape(match self {
            Self::Path(path) | Self::Object { path, .. } => path,
        })
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(untagged)]
pub enum KitEntry {
    Source(String),
    WithArgs {
        source: String,
        args: BTreeMap<String, String>,
    },
}

impl KitEntry {
    pub fn source(&self) -> String {
        match self {
            Self::Source(source) | Self::WithArgs { source, .. } => unescape(source),
        }
    }

    pub fn arguments(&self) -> BTreeMap<String, String> {
        match self {
            Self::Source(_) => BTreeMap::new(),
            Self::WithArgs { args, .. } => {
                args.iter().map(|(k, v)| (k.clone(), unescape(v))).collect()
            }
        }
    }
}

pub fn escape(value: &str) -> String {
    value.replace("${{", "$${{")
}

fn unescape(value: &str) -> String {
    value.replace("$${{", "${{")
}

#[derive(Deserialize)]
pub struct AllowedSources {
    pub value: SourceList,
    pub source: Option<String>,
    pub locked: Option<bool>,
    pub managed: Option<bool>,
    pub read_only: Option<bool>,
}

// Different sbx releases encode a list setting directly or as a JSON string.
#[derive(Deserialize)]
#[serde(untagged)]
pub enum SourceList {
    List(Vec<String>),
    Encoded(String),
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    #[allow(clippy::expect_used)]
    fn rewrite_preserves_unknown_settings_and_escapes_paths() {
        let original = "name: old\nworkspace: {path: /old, clone: true, extra: 7}\nother: enabled";
        let result = rewrite_yaml(original, "new", Some("/${{path}}")).expect("rewrite");
        let yaml: serde_yaml_ng::Value = serde_yaml_ng::from_str(&result).expect("valid YAML");
        assert_eq!(yaml["name"], "new");
        assert_eq!(yaml["other"], "enabled");
        assert_eq!(yaml["workspace"]["extra"], 7);
        assert_eq!(yaml["workspace"]["clone"], true);
        assert_eq!(yaml["workspace"]["path"], "/$${{path}}");
    }

    #[test]
    #[allow(clippy::expect_used)]
    fn mcp_hooks_round_trip_only_servers_sandy_loads() {
        let servers = vec!["notion".to_string(), "filesystem".to_string()];
        let environment = Environment {
            schema_version: "1".into(),
            name: "demo".into(),
            agent: "claude".into(),
            workspace: None,
            kits: Vec::new(),
            lifecycle: mcp_lifecycle(&servers),
        };
        let yaml = environment.to_yaml().expect("encode");
        assert!(yaml.contains("postCreate"));
        assert!(yaml.contains("$SBX_SANDBOX_NAME"));
        let parsed = Environment::from_yaml(&yaml).expect("decode");
        assert_eq!(parsed.mcp_servers(), servers);
        assert!(mcp_lifecycle(&[]).is_none());
    }

    #[test]
    #[allow(clippy::expect_used)]
    fn unrelated_lifecycle_commands_are_not_reported_as_mcp_servers() {
        let yaml = "schemaVersion: '1'\nname: demo\nagent: shell\nlifecycle:\n  postCreate:\n    - name: Audit\n      command: ./audit.sh\n";
        let parsed = Environment::from_yaml(yaml).expect("decode");
        assert!(parsed.mcp_servers().is_empty());
    }
}
