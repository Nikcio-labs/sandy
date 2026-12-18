//! `sbx env` file format and interpolation rules.

use std::collections::{BTreeMap, HashSet};
use std::path::{Path, PathBuf};

use serde::{Deserialize, Deserializer, Serialize};

use crate::text::without_stream_bom;
use crate::yaml::{YamlLimits, check_yaml};

/// Maximum size of a template YAML document accepted by Sandy (4 MiB). Far above ordinary `sbxenv.yaml` files while keeping parallel list/warning parses and round-trip checks bounded in memory.
pub const MAX_ENVIRONMENT_BYTES: usize = 4 * 1024 * 1024;

/// Maximum raw `{` / `[` flow-collection openers in an environment file. Libyaml's scanner cost grows with open flow depth, so bounding total openers keeps parse latency bounded while still allowing hundreds of inline arrays, maps, or `${{ ... }}` interpolations.
pub const MAX_ENVIRONMENT_FLOW_OPENERS: usize = 2_048;

/// Maximum expanded YAML nodes and scalar bytes when aliases are present.
const MAX_ENVIRONMENT_YAML_NODES: usize = 100_000;
const MAX_ENVIRONMENT_EXPANDED_BYTES: usize = 16 * 1024 * 1024;

const ENVIRONMENT_LIMITS: YamlLimits = YamlLimits {
    label: "template YAML",
    max_bytes: MAX_ENVIRONMENT_BYTES,
    max_asterisks: None,
    max_flow_openers: MAX_ENVIRONMENT_FLOW_OPENERS,
    max_nodes: MAX_ENVIRONMENT_YAML_NODES,
    max_expanded_bytes: MAX_ENVIRONMENT_EXPANDED_BYTES,
};

fn deserialize_schema_version<'de, D>(deserializer: D) -> Result<String, D::Error>
where
    D: Deserializer<'de>,
{
    #[derive(Deserialize)]
    #[serde(untagged)]
    enum RawVersion {
        Text(String),
        Number(u64),
    }
    match RawVersion::deserialize(deserializer)? {
        RawVersion::Text(text) => Ok(text),
        RawVersion::Number(number) => Ok(number.to_string()),
    }
}

fn deserialize_kit_args<'de, D>(deserializer: D) -> Result<BTreeMap<String, String>, D::Error>
where
    D: Deserializer<'de>,
{
    #[derive(Deserialize)]
    #[serde(untagged)]
    enum RawArg {
        Text(String),
        Bool(bool),
        Int(i64),
        Uint(u64),
        Float(f64),
    }
    let raw = BTreeMap::<String, RawArg>::deserialize(deserializer)?;
    Ok(raw
        .into_iter()
        .map(|(key, value)| {
            let text = match value {
                RawArg::Text(text) => text,
                RawArg::Bool(value) => value.to_string(),
                RawArg::Int(value) => value.to_string(),
                RawArg::Uint(value) => value.to_string(),
                RawArg::Float(value) => value.to_string(),
            };
            (key, text)
        })
        .collect())
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Environment {
    #[serde(deserialize_with = "deserialize_schema_version")]
    pub schema_version: String,
    #[serde(default)]
    pub name: String,
    pub agent: String,
    /// Omitted for mountless sandboxes: no host directory is bound into the sandbox, isolating it from the host file system.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub workspace: Option<Workspace>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub additional_workspaces: Vec<AdditionalWorkspace>,
    #[serde(default, skip_serializing_if = "BTreeMap::is_empty")]
    pub mounts: BTreeMap<String, String>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub kits: Vec<KitEntry>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub lifecycle: Option<Lifecycle>,
}

impl Environment {
    /// Validate size, flow-collection opener count, and alias expansion bounds before handing template YAML to `serde_yaml_ng`.
    pub fn check_yaml(content: &str) -> Result<(), String> {
        check_yaml(without_stream_bom(content), &ENVIRONMENT_LIMITS)
    }

    pub fn from_yaml(content: &str) -> Result<Self, String> {
        Self::check_yaml(content)?;
        serde_yaml_ng::from_str(without_stream_bom(content)).map_err(|e| e.to_string())
    }

    pub fn to_yaml(&self) -> Result<String, serde_yaml_ng::Error> {
        serde_yaml_ng::to_string(self)
    }

    /// Unknown fields, including nested fields, disappear during typed deserialization.
    pub fn round_trips(&self, content: &str) -> bool {
        if Self::check_yaml(content).is_err() {
            return false;
        }
        let Ok(original) =
            serde_yaml_ng::from_str::<serde_yaml_ng::Value>(without_stream_bom(content))
        else {
            return false;
        };
        serde_yaml_ng::to_value(self).is_ok_and(|generated| generated == original)
    }

    /// The `agent:` field with the interpolation escape removed; every field sbx re-parses round-trips through `escape`/`unescape` (see `Workspace::path` and `KitEntry::arguments`).
    pub fn agent_name(&self) -> String {
        unescape(&self.agent)
    }

    pub fn mount_paths(&self) -> impl Iterator<Item = String> + '_ {
        self.mounts.values().map(|path| unescape(path))
    }

    /// `sbx` rejects `additionalWorkspaces` unless the same file declares a primary `workspace:`. A blank string, whitespace, `null`, and `{ path: "" }` all behave as absent, so they count as no primary.
    pub fn ensure_additional_have_primary(&self) -> Result<(), String> {
        self.ensure_additional_have_primary_with(
            self.workspace.as_ref().map(Workspace::path).as_deref(),
        )
    }

    /// Callers pass the primary workspace the generated file will actually declare; a blank value counts as absent.
    pub fn ensure_additional_have_primary_with(&self, primary: Option<&str>) -> Result<(), String> {
        if self.additional_workspaces.is_empty()
            || primary.is_some_and(|path| !path.trim().is_empty())
        {
            return Ok(());
        }
        Err(
            "Docker Sandboxes requires a main workspace for additional workspaces; add one, or launch mountless (which drops them)."
                .into(),
        )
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

/// Docker's lifecycle extension point. `postCreate` runs on the host after a new sandbox exists and is skipped when attaching to an existing one.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Lifecycle {
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub post_create: Vec<LifecycleCommand>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct LifecycleCommand {
    #[serde(default)]
    pub name: String,
    pub command: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub timeout: Option<String>,
}

/// The lifecycle variable reference that the host shell expands. Commands run in the platform shell, so Windows uses cmd-style `%NAME%` and Unix uses `$NAME`.
pub fn mcp_sandbox_name_token() -> &'static str {
    if cfg!(windows) {
        "%SBX_SANDBOX_NAME%"
    } else {
        "$SBX_SANDBOX_NAME"
    }
}

/// The hooks that attach registered servers to a newly created sandbox. The platform's lifecycle token keeps a template portable across launch names; [`rewrite_yaml`] normalizes older generated hooks to this host's syntax.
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

/// Top-level service names declared under `secrets:` in an `sbxenv.yaml` file. Kept outside [`Environment`] so adding `secrets:` continues to mark a managed template as Custom YAML rather than wizard-editable.
pub fn environment_secret_names(content: &str) -> HashSet<String> {
    if Environment::check_yaml(content).is_err() {
        return HashSet::new();
    }
    let Ok(document) = serde_yaml_ng::from_str::<serde_yaml_ng::Value>(without_stream_bom(content))
    else {
        return HashSet::new();
    };
    let Some(secrets) = document
        .as_mapping()
        .and_then(|map| map.get("secrets"))
        .and_then(serde_yaml_ng::Value::as_mapping)
    else {
        return HashSet::new();
    };
    secrets
        .keys()
        .filter_map(serde_yaml_ng::Value::as_str)
        .map(str::trim)
        .filter(|name| !name.is_empty())
        .map(String::from)
        .collect()
}

/// Patch the document rather than reserializing the known fields: users may have added other settings, including extra keys on a workspace object.
///
/// `drop_additional_workspaces` is the launch caller's explicit mountless choice. A launch that keeps mounts must first confirm `sbx` accepts the file (see [`Environment::ensure_additional_have_primary`]); this function only patches the document.
pub fn rewrite_yaml(
    content: &str,
    name: &str,
    workspace: Option<&str>,
    drop_additional_workspaces: bool,
) -> Result<String, String> {
    use serde_yaml_ng::Value;
    let mut document: Value =
        serde_yaml_ng::from_str(without_stream_bom(content)).map_err(|e| e.to_string())?;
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
        fields.remove("mounts");
    }
    rewrite_mcp_hooks(&mut document);
    serde_yaml_ng::to_string(&document).map_err(|e| e.to_string())
}

/// Normalize the generated post-create commands to this host's lifecycle token. Other lifecycle commands are left byte-for-byte.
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
        #[serde(default, deserialize_with = "deserialize_kit_args")]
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

/// Bare registry references are not paths, but a relative ZIP can omit `./`.
pub fn is_relative_local_path(value: &str) -> bool {
    value == "."
        || value == ".."
        || value.starts_with("./")
        || value.starts_with("../")
        || value.starts_with(".\\")
        || value.starts_with("..\\")
        || (!Path::new(value).is_absolute() && !value.contains("://") && value.ends_with(".zip"))
}

/// Build a minimal `sbxenv.yaml` overlay that overrides only `workspace`. Passing the original local file followed by this overlay to `sbx env create` keeps every relative path in the original file resolving against its own directory without editing the original file.
pub fn workspace_override_yaml(original_content: &str, workspace: &str) -> Result<String, String> {
    use serde_yaml_ng::{Mapping, Value};
    let document: Value =
        serde_yaml_ng::from_str(without_stream_bom(original_content)).map_err(|e| e.to_string())?;
    let fields = document
        .as_mapping()
        .ok_or("Environment file is not a mapping")?;
    let mut overlay = Mapping::new();
    overlay.insert("schemaVersion".into(), Value::String("1".into()));
    let escaped = Value::String(escape(workspace));
    if let Some(Value::Mapping(object)) = fields.get("workspace") {
        let mut updated = object.clone();
        updated.insert("path".into(), escaped);
        overlay.insert("workspace".into(), Value::Mapping(updated));
    } else {
        overlay.insert("workspace".into(), escaped);
    }
    serde_yaml_ng::to_string(&Value::Mapping(overlay)).map_err(|e| e.to_string())
}

/// Prepare a mountless launch snapshot from a local environment file without editing the original file. Because `sbx` multi-file merge cannot remove `workspace:` or clear `additionalWorkspaces:`, this strips both mount keys and resolves relative kit paths and `${{ env.fileDir }}` / `${{ env.projectDir }}` references against `base_dir` so the snapshot works from Sandy's launch directory.
pub fn rewrite_local_mountless_yaml(
    content: &str,
    name: &str,
    base_dir: &Path,
) -> Result<String, String> {
    let stripped = rewrite_yaml(content, name, None, true)?;
    resolve_snapshot_paths(&stripped, base_dir)
}

/// A snapshot lives in a different directory. Resolve paths before validation so Sandy checks the same directories that sbx will actually receive.
pub fn resolve_snapshot_paths(content: &str, base_dir: &Path) -> Result<String, String> {
    use serde_yaml_ng::Value;
    let mut document: Value =
        serde_yaml_ng::from_str(without_stream_bom(content)).map_err(|e| e.to_string())?;
    let base_text = base_dir
        .to_str()
        .ok_or("Environment directory is not Unicode")?;
    replace_env_dir_in_value(&mut document, base_text);
    let fields = document
        .as_mapping_mut()
        .ok_or("Environment file is not a mapping")?;
    let resolve = |value: &mut Value| -> Result<(), String> {
        if let Value::String(path) = value
            && !path.is_empty()
            && !Path::new(path).is_absolute()
            && !path.contains("${{")
        {
            *path = resolve_relative_path(path, base_dir)?;
        }
        Ok(())
    };
    if let Some(workspace) = fields.get_mut("workspace") {
        if workspace.is_mapping() {
            resolve(&mut workspace["path"])?;
        } else {
            resolve(workspace)?;
        }
    }
    if let Some(Value::Sequence(extras)) = fields.get_mut("additionalWorkspaces") {
        for extra in extras {
            if let Some(path) = extra.get_mut("path") {
                resolve(path)?;
            }
        }
    }
    if let Some(Value::Mapping(mounts)) = fields.get_mut("mounts") {
        for (_, host) in mounts {
            resolve(host)?;
        }
    }
    if let Some(Value::Mapping(lifecycle)) = fields.get_mut("lifecycle") {
        for (_, phase) in lifecycle {
            if let Value::Sequence(commands) = phase {
                for command in commands {
                    if let Some(dir) = command.get_mut("workdir") {
                        resolve(dir)?;
                    }
                }
            }
        }
    }
    if let Some(Value::Sequence(kits)) = fields.get_mut("kits") {
        for entry in kits {
            match entry {
                Value::String(source) => {
                    *source = resolve_kit_source_for_snapshot(source, base_dir)?;
                }
                Value::Mapping(object) => {
                    if let Some(Value::String(source)) = object.get_mut("source") {
                        *source = resolve_kit_source_for_snapshot(source, base_dir)?;
                    }
                }
                _ => {}
            }
        }
    }
    serde_yaml_ng::to_string(&document).map_err(|e| e.to_string())
}

fn resolve_kit_source_for_snapshot(source: &str, base_dir: &Path) -> Result<String, String> {
    let raw = unescape(source);
    if !is_relative_local_path(&raw) {
        return Ok(source.to_string());
    }
    resolve_relative_path(source, base_dir)
}

fn resolve_relative_path(source: &str, base_dir: &Path) -> Result<String, String> {
    let joined = normalize_joined_path(base_dir, Path::new(&unescape(source)));
    let text = joined
        .to_str()
        .ok_or_else(|| format!("Path is not valid Unicode: {}", joined.display()))?;
    Ok(escape(text))
}

fn normalize_joined_path(base_dir: &Path, relative: &Path) -> PathBuf {
    use std::path::Component;
    let mut result = base_dir.to_path_buf();
    for component in relative.components() {
        match component {
            Component::CurDir => {}
            Component::ParentDir => {
                result.pop();
            }
            Component::Normal(part) => result.push(part),
            Component::RootDir | Component::Prefix(_) => result.push(component.as_os_str()),
        }
    }
    result
}

fn replace_env_dir_in_value(value: &mut serde_yaml_ng::Value, base_dir: &str) {
    use serde_yaml_ng::Value;
    match value {
        Value::String(text) => {
            *text = replace_unescaped_env_dir(text, base_dir);
        }
        Value::Sequence(items) => {
            for item in items {
                replace_env_dir_in_value(item, base_dir);
            }
        }
        Value::Mapping(map) => {
            for (_, entry) in map.iter_mut() {
                replace_env_dir_in_value(entry, base_dir);
            }
        }
        _ => {}
    }
}

/// Replace unescaped `${{ env.fileDir }}` and `${{ env.projectDir }}` interpolations with the escaped original directory while leaving literal `$${{ ... }}` escapes untouched.
fn replace_unescaped_env_dir(text: &str, base_dir: &str) -> String {
    if !text.contains("${{") {
        return text.to_string();
    }
    let escaped_dir = escape(base_dir);
    let mut out = String::with_capacity(text.len());
    let mut rest = text;
    while let Some(pos) = rest.find("${{") {
        if pos > 0 && rest.as_bytes()[pos - 1] == b'$' {
            // `$${{` is an escaped literal sequence, not an interpolation.
            out.push_str(&rest[..pos + 3]);
            rest = &rest[pos + 3..];
            continue;
        }
        out.push_str(&rest[..pos]);
        let after_open = &rest[pos + 3..];
        if let Some(close) = after_open.find("}}") {
            let expr = after_open[..close].trim();
            if expr == "env.fileDir" || expr == "env.projectDir" {
                out.push_str(&escaped_dir);
                rest = &after_open[close + 2..];
                continue;
            }
        }
        out.push_str("${{");
        rest = after_open;
    }
    out.push_str(rest);
    out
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

        // The patcher keeps or drops `additionalWorkspaces` exactly as the caller asks; launch validation decides whether the resulting file is acceptable to sbx.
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
    fn additional_workspaces_require_a_non_blank_primary() {
        let parse = |workspace: &str| {
            Environment::from_yaml(&format!(
                "schemaVersion: '1'\nagent: shell\n{workspace}additionalWorkspaces:\n  - path: /extra\n"
            ))
            .expect("decode")
        };
        for workspace in [
            "",
            "workspace: ''\n",
            "workspace: '   '\n",
            "workspace: null\n",
            "workspace: {path: ''}\n",
            "mounts:\n  /cache: /cache\n",
        ] {
            assert!(
                parse(workspace).ensure_additional_have_primary().is_err(),
                "{workspace:?} should need a primary workspace"
            );
        }
        assert!(
            parse("workspace: /host/app\n")
                .ensure_additional_have_primary()
                .is_ok()
        );
        let no_extras =
            Environment::from_yaml("schemaVersion: '1'\nagent: shell\n").expect("decode");
        assert!(no_extras.ensure_additional_have_primary().is_ok());
    }

    #[test]
    #[allow(clippy::expect_used)]
    fn a_supplied_primary_satisfies_additional_workspaces() {
        let extras = Environment::from_yaml(
            "schemaVersion: '1'\nagent: shell\nadditionalWorkspaces:\n  - path: /extra\n",
        )
        .expect("decode");
        assert!(extras.ensure_additional_have_primary().is_err());
        assert!(
            extras
                .ensure_additional_have_primary_with(Some("/host/app"))
                .is_ok()
        );
        for blank in [None, Some(""), Some("   ")] {
            assert!(extras.ensure_additional_have_primary_with(blank).is_err());
        }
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
            mounts: BTreeMap::new(),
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
            mounts: BTreeMap::new(),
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

    #[test]
    #[allow(clippy::expect_used)]
    fn parses_numeric_schema_version_optional_name_and_scalar_kit_args() {
        let yaml = "schemaVersion: 1\nagent: shell\nworkspace: ./app\nkits:\n  - source: ./kits/node\n    args:\n      version: 22\n      strict: true\n";
        let parsed = Environment::from_yaml(yaml).expect("decode");
        assert_eq!(parsed.schema_version, "1");
        assert_eq!(parsed.name, "");
        assert_eq!(parsed.agent_name(), "shell");
        assert_eq!(
            parsed.workspace.as_ref().map(Workspace::path).as_deref(),
            Some("./app")
        );
        assert_eq!(parsed.kits[0].source(), "./kits/node");
        assert_eq!(
            parsed.kits[0]
                .arguments()
                .get("version")
                .map(String::as_str),
            Some("22")
        );
        assert_eq!(
            parsed.kits[0].arguments().get("strict").map(String::as_str),
            Some("true")
        );
    }

    #[test]
    #[allow(clippy::expect_used)]
    fn workspace_override_preserves_clone_and_extra_keys() {
        let original = "schemaVersion: '1'\nagent: claude\nworkspace:\n  path: ./app\n  clone: true\n  extra: 42\nkits:\n  - ./kits/node\n";
        let overlay = workspace_override_yaml(original, "/work/${{proj}}").expect("overlay");
        let yaml: serde_yaml_ng::Value = serde_yaml_ng::from_str(&overlay).expect("valid YAML");
        assert_eq!(yaml["schemaVersion"], "1");
        assert_eq!(yaml["workspace"]["path"], "/work/$${{proj}}");
        assert_eq!(yaml["workspace"]["clone"], true);
        assert_eq!(yaml["workspace"]["extra"], 42);
        assert!(yaml.get("kits").is_none());
    }

    #[test]
    #[allow(clippy::expect_used)]
    fn mountless_local_snapshot_resolves_relative_kits_and_env_dirs() {
        let original = "schemaVersion: '1'\nname: demo\nagent: shell\nworkspace: ./app\nadditionalWorkspaces:\n  - path: ../docs\nkits:\n  - ./kits/node\n  - source: ../shared/python\n    args:\n      dir: '${{ env.fileDir }}/cache'\n      literal: '$${{ env.fileDir }}/kept'\n";
        let rewritten =
            rewrite_local_mountless_yaml(original, "isolated", Path::new("/repo/envs/dev"))
                .expect("rewrite");
        let yaml: serde_yaml_ng::Value = serde_yaml_ng::from_str(&rewritten).expect("valid YAML");
        assert_eq!(yaml["name"], "isolated");
        assert!(yaml.get("workspace").is_none());
        assert!(yaml.get("additionalWorkspaces").is_none());
        assert_eq!(yaml["kits"][0], "/repo/envs/dev/kits/node");
        assert_eq!(yaml["kits"][1]["source"], "/repo/envs/shared/python");
        assert_eq!(yaml["kits"][1]["args"]["dir"], "/repo/envs/dev/cache");
        assert_eq!(
            yaml["kits"][1]["args"]["literal"],
            "$${{ env.fileDir }}/kept"
        );
    }

    const BOM: &str = "\u{feff}";
    const BOM_DOCUMENT: &str = "schemaVersion: '1'\nname: probe\nagent: shell\nworkspace: ./app\nmounts:\n  /cache: ./cache\n";

    #[test]
    #[allow(clippy::expect_used)]
    fn from_yaml_accepts_one_leading_stream_bom() {
        let plain = Environment::from_yaml(BOM_DOCUMENT).expect("plain");
        let with_bom = Environment::from_yaml(&format!("{BOM}{BOM_DOCUMENT}")).expect("bom");
        assert_eq!(with_bom.name, plain.name);
        assert_eq!(with_bom.agent_name(), "shell");
        assert_eq!(with_bom.mounts, plain.mounts);
        assert_eq!(
            with_bom.workspace.as_ref().map(Workspace::path).as_deref(),
            Some("./app")
        );
    }

    #[test]
    #[allow(clippy::expect_used)]
    fn from_yaml_rejects_deep_flow_openers_and_alias_bombs_before_expansion() {
        let deep = "[".repeat(MAX_ENVIRONMENT_FLOW_OPENERS + 1);
        let error = Environment::from_yaml(&deep).expect_err("deep flow openers must fail");
        assert!(error.contains("flow-collection openers"), "{error}");

        let leaf = vec!["x"; 1_000].join(",");
        let mut bomb = format!("schemaVersion: '1'\nagent: shell\nl0: &l0 [{leaf}]\n");
        for level in 1..=5 {
            let prev = level - 1;
            bomb.push_str(&format!(
                "l{level}: &l{level} [*l{prev}, *l{prev}, *l{prev}]\n"
            ));
        }
        let error = Environment::from_yaml(&bomb).expect_err("alias bomb must fail");
        assert!(error.contains("YAML nodes"), "{error}");

        let oversized = format!(
            "schemaVersion: '1'\nagent: shell\nname: {}\n",
            "a".repeat(MAX_ENVIRONMENT_BYTES)
        );
        let error = Environment::from_yaml(&oversized).expect_err("oversized YAML must fail");
        assert!(error.contains("limit is"), "{error}");
    }

    #[test]
    #[allow(clippy::expect_used)]
    fn only_a_leading_stream_bom_is_stripped() {
        let quoted =
            Environment::from_yaml("schemaVersion: '1'\nagent: shell\nname: \"\u{feff}probe\"\n")
                .expect("quoted");
        assert_eq!(quoted.name, "\u{feff}probe");

        // A BOM is a stream signature, not whitespace: after another key it stays an error, and only one is legal.
        assert!(
            Environment::from_yaml("schemaVersion: '1'\nagent: shell\n\u{feff}name: probe\n")
                .is_err()
        );
        assert!(Environment::from_yaml(&format!("{BOM}{BOM}{BOM_DOCUMENT}")).is_err());

        // Windows Notepad and PowerShell 5.1 write BOM plus CRLF.
        let crlf = BOM_DOCUMENT.replace('\n', "\r\n");
        let parsed = Environment::from_yaml(&format!("{BOM}{crlf}")).expect("crlf");
        assert_eq!(parsed.agent_name(), "shell");
    }

    #[test]
    #[allow(clippy::expect_used)]
    fn round_trips_ignores_a_leading_stream_bom() {
        let environment = Environment::from_yaml(BOM_DOCUMENT).expect("decode");
        assert!(environment.round_trips(BOM_DOCUMENT));
        assert!(environment.round_trips(&format!("{BOM}{BOM_DOCUMENT}")));
    }

    #[test]
    #[allow(clippy::expect_used)]
    fn rewrite_entry_points_accept_a_leading_stream_bom_and_emit_none() {
        let with_bom = format!("{BOM}{BOM_DOCUMENT}");

        let rewritten = rewrite_yaml(&with_bom, "renamed", Some("/work"), false).expect("rewrite");
        assert!(!rewritten.starts_with('\u{feff}'));
        let parsed = Environment::from_yaml(&rewritten).expect("decode rewrite");
        assert_eq!(parsed.name, "renamed");

        let overlay = workspace_override_yaml(&with_bom, "/work").expect("overlay");
        assert!(!overlay.starts_with('\u{feff}'));
        let parsed: serde_yaml_ng::Value = serde_yaml_ng::from_str(&overlay).expect("valid YAML");
        assert_eq!(parsed["workspace"], "/work");

        let resolved =
            resolve_snapshot_paths(&with_bom, Path::new("/repo/envs/dev")).expect("resolve");
        assert!(!resolved.starts_with('\u{feff}'));
        let parsed = Environment::from_yaml(&resolved).expect("decode snapshot");
        assert_eq!(
            parsed.workspace.as_ref().map(Workspace::path).as_deref(),
            Some("/repo/envs/dev/app")
        );
        assert_eq!(parsed.mounts["/cache"], "/repo/envs/dev/cache");

        let mountless =
            rewrite_local_mountless_yaml(&with_bom, "isolated", Path::new("/repo/envs/dev"))
                .expect("mountless");
        assert!(!mountless.starts_with('\u{feff}'));
        let parsed = Environment::from_yaml(&mountless).expect("decode mountless");
        assert!(parsed.workspace.is_none());
        assert!(parsed.mounts.is_empty());
    }

    #[test]
    #[allow(clippy::expect_used)]
    fn to_yaml_never_emits_a_stream_bom() {
        let environment = Environment::from_yaml(&format!("{BOM}{BOM_DOCUMENT}")).expect("decode");
        let yaml = environment.to_yaml().expect("encode");
        assert!(!yaml.starts_with('\u{feff}'));
    }

    #[test]
    #[allow(clippy::expect_used)]
    fn from_yaml_allows_large_pinned_json_arguments_within_limits() {
        // A 512 KiB JSON string with 50 inline braces is well within both the 4 MiB size limit and the 2,048 flow-opener limit.
        let json_payload = format!(
            "{{\"items\":[{}],\"blob\":\"{}\"}}",
            (0..40)
                .map(|i| format!("{{\"id\":{i}}}"))
                .collect::<Vec<_>>()
                .join(","),
            "x".repeat(512 * 1024)
        );
        let yaml = format!(
            "schemaVersion: '1'\nagent: claude\nkits:\n  - source: github.com/team/kits//node\n    args:\n      config: '{json_payload}'\n"
        );
        let parsed = Environment::from_yaml(&yaml).expect("valid large JSON arg must parse");
        assert_eq!(parsed.agent, "claude");
    }
}
