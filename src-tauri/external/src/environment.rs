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
}
