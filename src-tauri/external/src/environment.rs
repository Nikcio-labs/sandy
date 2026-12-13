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
    pub additional_workspaces: Vec<AdditionalWorkspace>,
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
        self.lifecycle
            .iter()
            .flat_map(|lifecycle| &lifecycle.post_create)
            .filter(|command| command.name == "Load MCP server tools")
            .filter_map(|command| {
                command
                    .command
                    .strip_prefix(prefix)
                    .and_then(|rest| rest.split_once("\" --sandbox \""))
                    .map(|(server, _)| server.to_string())
            })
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

/// The lifecycle variable reference that the host shell expands. Commands run
/// in the platform shell, so Windows uses cmd-style `%NAME%` and Unix uses
/// `$NAME`.
pub fn mcp_sandbox_name_token() -> &'static str {
    if cfg!(windows) {
        "%SBX_SANDBOX_NAME%"
    } else {
        "$SBX_SANDBOX_NAME"
    }
}

/// The hooks that attach registered servers to a newly created sandbox. The
/// platform's lifecycle token keeps a template portable across launch names;
/// [`rewrite_yaml`] normalizes older generated hooks to this host's syntax.
pub fn mcp_lifecycle(servers: &[String]) -> Option<Lifecycle> {
    (!servers.is_empty()).then(|| Lifecycle {
        post_create: servers
            .iter()
            .map(|server| LifecycleCommand {
                name: "Load MCP server tools".to_string(),
                command: format!(
                    "sbx mcp load \"{server}\" --sandbox \"{}\"",
                    mcp_sandbox_name_token()
                ),
                timeout: Some("3m".to_string()),
            })
            .collect(),
    })
}

/// Patch the document rather than reserializing the known fields: users may
/// have added other settings, including extra keys on a workspace object.
///
/// `drop_additional_workspaces` is the launch caller's explicit mountless
/// choice, not a consequence of an absent primary workspace: a launch that
/// keeps the template's mounts may legitimately have no primary workspace
/// while still mounting additional host folders.
pub fn rewrite_yaml(
    content: &str,
    name: &str,
    workspace: Option<&str>,
    drop_additional_workspaces: bool,
) -> Result<String, String> {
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
    if drop_additional_workspaces {
        fields.remove("additionalWorkspaces");
    }
    rewrite_mcp_hooks(&mut document);
    serde_yaml_ng::to_string(&document).map_err(|e| e.to_string())
}

/// Normalize the generated post-create commands to this host's lifecycle token.
/// Other lifecycle commands are left byte-for-byte.
fn rewrite_mcp_hooks(document: &mut serde_yaml_ng::Value) {
    use serde_yaml_ng::Value;
    let token = mcp_sandbox_name_token();
    let Some(fields) = document.as_mapping_mut() else {
        return;
    };
    let Some(Value::Mapping(lifecycle)) = fields.get_mut("lifecycle") else {
        return;
    };
    let Some(Value::Sequence(commands)) = lifecycle.get_mut("postCreate") else {
        return;
    };
    for command in commands {
        let Some(command) = command.as_mapping_mut() else {
            continue;
        };
        if command.get("name").and_then(Value::as_str) != Some("Load MCP server tools") {
            continue;
        }
        let Some(Value::String(text)) = command.get_mut("command") else {
            continue;
        };
        if !text.starts_with("sbx mcp load \"") {
            continue;
        }
        if let Some(index) = text.rfind("\" --sandbox \"") {
            let prefix = text[..index].to_string();
            *text = format!("{prefix}\" --sandbox \"{token}\"");
        }
    }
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

    pub fn is_clone(&self) -> bool {
        matches!(self, Self::Object { clone: true, .. })
    }
}

fn is_false(value: &bool) -> bool {
    !*value
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AdditionalWorkspace {
    pub path: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub target: Option<String>,
    #[serde(default, skip_serializing_if = "is_false")]
    pub read_only: bool,
}

impl AdditionalWorkspace {
    pub fn host_path(&self) -> String {
        unescape(&self.path)
    }

    pub fn target_path(&self) -> Option<String> {
        self.target.as_deref().map(unescape)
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
        let original = "name: old\nworkspace: {path: /old, clone: true, extra: 7}\nadditionalWorkspaces:\n  - path: /extra\n    target: /workspace/extra\n    readOnly: true\nother: enabled";
        let result = rewrite_yaml(original, "new", Some("/${{path}}"), false).expect("rewrite");
        let yaml: serde_yaml_ng::Value = serde_yaml_ng::from_str(&result).expect("valid YAML");
        assert_eq!(yaml["name"], "new");
        assert_eq!(yaml["other"], "enabled");
        assert_eq!(yaml["workspace"]["extra"], 7);
        assert_eq!(yaml["workspace"]["clone"], true);
        assert_eq!(yaml["workspace"]["path"], "/$${{path}}");
        assert_eq!(yaml["additionalWorkspaces"][0]["path"], "/extra");

        let mountless = rewrite_yaml(original, "isolated", None, true).expect("rewrite mountless");
        let yaml: serde_yaml_ng::Value = serde_yaml_ng::from_str(&mountless).expect("valid YAML");
        assert!(yaml.get("workspace").is_none());
        assert!(yaml.get("additionalWorkspaces").is_none());

        // A template without a primary workspace keeps its additional mounts
        // unless the launch explicitly asks to drop every host mount.
        let additional_only =
            "name: extra-only\nadditionalWorkspaces:\n  - path: /extra\n    readOnly: true\n";
        let preserved =
            rewrite_yaml(additional_only, "renamed", None, false).expect("preserve extras");
        let yaml: serde_yaml_ng::Value = serde_yaml_ng::from_str(&preserved).expect("valid YAML");
        assert!(yaml.get("workspace").is_none());
        assert_eq!(yaml["additionalWorkspaces"][0]["path"], "/extra");

        let dropped = rewrite_yaml(additional_only, "renamed", None, true).expect("drop extras");
        let yaml: serde_yaml_ng::Value = serde_yaml_ng::from_str(&dropped).expect("valid YAML");
        assert!(yaml.get("additionalWorkspaces").is_none());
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
            additional_workspaces: vec![],
            kits: Vec::new(),
            lifecycle: mcp_lifecycle(&servers),
        };
        let yaml = environment.to_yaml().expect("encode");
        assert!(yaml.contains("postCreate"));
        assert!(yaml.contains(&format!("--sandbox \"{}\"", mcp_sandbox_name_token())));
        let parsed = Environment::from_yaml(&yaml).expect("decode");
        assert_eq!(parsed.mcp_servers(), servers);
        assert!(mcp_lifecycle(&[]).is_none());
    }

    #[test]
    #[allow(clippy::expect_used)]
    fn launch_normalizes_only_generated_mcp_hooks_to_the_platform_token() {
        let environment = Environment {
            schema_version: "1".into(),
            name: "old".into(),
            agent: "claude".into(),
            workspace: None,
            additional_workspaces: vec![],
            kits: Vec::new(),
            lifecycle: Some(Lifecycle {
                post_create: vec![
                    LifecycleCommand {
                        name: "Load MCP server tools".into(),
                        command: "sbx mcp load \"notion\" --sandbox \"old\"".into(),
                        timeout: Some("3m".into()),
                    },
                    LifecycleCommand {
                        name: "Audit".into(),
                        command: "sbx mcp load \"notion\" --sandbox \"keep-me\"".into(),
                        timeout: None,
                    },
                ],
            }),
        };
        let yaml = environment.to_yaml().expect("encode");
        let rewritten = rewrite_yaml(&yaml, "new", None, false).expect("rewrite");
        let parsed = Environment::from_yaml(&rewritten).expect("decode");
        assert_eq!(parsed.name, "new");
        let commands = &parsed.lifecycle.as_ref().expect("lifecycle").post_create;
        assert_eq!(
            commands[0].command,
            format!(
                "sbx mcp load \"notion\" --sandbox \"{}\"",
                mcp_sandbox_name_token()
            )
        );
        assert_eq!(
            commands[1].command,
            "sbx mcp load \"notion\" --sandbox \"keep-me\""
        );
        assert_eq!(parsed.mcp_servers(), ["notion"]);
    }

    #[test]
    #[allow(clippy::expect_used)]
    fn unrelated_lifecycle_commands_are_not_reported_as_mcp_servers() {
        let yaml = "schemaVersion: '1'\nname: demo\nagent: shell\nlifecycle:\n  postCreate:\n    - name: Audit\n      command: ./audit.sh\n";
        let parsed = Environment::from_yaml(yaml).expect("decode");
        assert!(parsed.mcp_servers().is_empty());
    }
}
