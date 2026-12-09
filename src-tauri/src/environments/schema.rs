//! The environment YAML document model (schema "1") and value escaping.

use std::collections::BTreeMap;

use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(super) struct Environment {
    pub(super) schema_version: String,
    pub(super) name: String,
    pub(super) agent: String,
    /// Omitted for mountless sandboxes: no host directory is bound into the
    /// sandbox, isolating it from the host file system.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub(super) workspace: Option<Workspace>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub(super) kits: Vec<KitEntry>,
}

impl Environment {
    /// The `agent:` field with the interpolation escape removed; every field
    /// sbx re-parses round-trips through `escape`/`unescape` (see
    /// `Workspace::path` and `KitEntry::arguments`).
    pub(super) fn agent_name(&self) -> String {
        unescape(&self.agent)
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(untagged)]
pub(super) enum Workspace {
    Path(String),
    Object {
        path: String,
        #[serde(default)]
        clone: bool,
    },
}

impl Workspace {
    pub(super) fn path(&self) -> String {
        unescape(match self {
            Self::Path(path) | Self::Object { path, .. } => path,
        })
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(untagged)]
pub(super) enum KitEntry {
    Source(String),
    WithArgs {
        source: String,
        args: BTreeMap<String, String>,
    },
}

impl KitEntry {
    pub(super) fn source(&self) -> String {
        match self {
            Self::Source(source) | Self::WithArgs { source, .. } => unescape(source),
        }
    }

    pub(super) fn arguments(&self) -> BTreeMap<String, String> {
        match self {
            Self::Source(_) => BTreeMap::new(),
            Self::WithArgs { args, .. } => {
                args.iter().map(|(k, v)| (k.clone(), unescape(v))).collect()
            }
        }
    }
}

pub(super) fn escape(value: &str) -> String {
    value.replace("${{", "$${{")
}

fn unescape(value: &str) -> String {
    value.replace("$${{", "${{")
}
