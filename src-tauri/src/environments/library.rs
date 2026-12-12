//! The persisted template library: saving, listing, and validating
//! environment templates against their selected kits.

use std::collections::BTreeMap;
use std::io::{Read, Write};
use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};

use crate::catalog::KitOption;
use crate::storage::{unique_id, write_json};

use super::LIBRARY;
use super::validation::{
    builtin, canonicalize, ensure_outside, path_string, selected, upgrade_legacy_builtin,
    validate_additional_target, validate_arguments, validate_mcp_servers, validate_name,
    validate_selection, workspace_path,
};
use sandy_external::environment::{
    AdditionalWorkspace, Environment, KitEntry, Workspace, escape, mcp_lifecycle,
};
use sandy_external::yaml;

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct WorkspaceMount {
    pub path: String,
    #[serde(default)]
    pub target: Option<String>,
    #[serde(default)]
    pub read_only: bool,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum TemplateSource {
    /// Created by Sandy's wizard; editable in Sandy and deleted with its file.
    #[default]
    Managed,
    /// Removing a link never deletes the user's file.
    LocalFile,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SavedTemplate {
    pub id: String,
    pub name: String,
    pub path: String,
    #[serde(default)]
    pub source: TemplateSource,
    pub agent: String,
    /// Empty for mountless templates: the sandbox has no host workspace.
    pub workspace: String,
    #[serde(default)]
    pub workspace_clone: bool,
    #[serde(default)]
    pub additional_workspaces: Vec<WorkspaceMount>,
    #[serde(default)]
    pub mcp_servers: Vec<String>,
    pub kit_version: Option<u8>,
    pub wizard_editable: bool,
    pub kit_mounts: Vec<String>,
    pub content: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SaveTemplateRequest {
    pub name: String,
    /// Empty for a mountless sandbox, isolated from the host file system.
    #[serde(default)]
    pub workspace: String,
    #[serde(default)]
    pub workspace_clone: bool,
    #[serde(default)]
    pub additional_workspaces: Vec<WorkspaceMount>,
    pub agent: KitOption,
    #[serde(default)]
    pub mixins: Vec<KitOption>,
    /// Keys are KitOption.id, never an ambiguous display name.
    #[serde(default)]
    pub arguments: BTreeMap<String, BTreeMap<String, String>>,
    #[serde(default)]
    pub mcp_servers: Vec<String>,
    #[serde(default)]
    pub save_path: Option<String>,
}

/// Editing keeps the saved file where it is, so there is no save_path here.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct UpdateTemplateRequest {
    pub name: String,
    /// Empty for a mountless sandbox, isolated from the host file system.
    #[serde(default)]
    pub workspace: String,
    #[serde(default)]
    pub workspace_clone: bool,
    #[serde(default)]
    pub additional_workspaces: Vec<WorkspaceMount>,
    pub agent: KitOption,
    #[serde(default)]
    pub mixins: Vec<KitOption>,
    /// Keys are KitOption.id, never an ambiguous display name.
    #[serde(default)]
    pub arguments: BTreeMap<String, BTreeMap<String, String>>,
    #[serde(default)]
    pub mcp_servers: Vec<String>,
}

/// Everything the editor needs to prefill the wizard: the saved summary, the
/// full kit metadata behind it, and the arguments already pinned in the file.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TemplateDetails {
    pub template: SavedTemplate,
    pub agent: KitOption,
    pub mixins: Vec<KitOption>,
    /// Keys are KitOption.id; the file itself keys arguments by kit source.
    pub arguments: BTreeMap<String, BTreeMap<String, String>>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub(super) struct TemplateRecord {
    pub(super) id: String,
    pub(super) path: String,
    #[serde(default)]
    pub(super) source: TemplateSource,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub(super) agent: Option<KitOption>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub(super) mixins: Vec<KitOption>,
}

pub(super) fn records(root: &Path) -> Result<Vec<TemplateRecord>, String> {
    let path = root.join("templates.json");
    match std::fs::read(&path) {
        Ok(bytes) => {
            let mut library: Vec<TemplateRecord> = serde_json::from_slice(&bytes)
                .map_err(|e| format!("Cannot read template library {}: {e}", path.display()))?;
            // The single read path upgrades pre-sbx-0.51.0 built-in records
            // in memory: templates.json is left untouched, and the rest of
            // the library only ever sees v3 built-ins.
            for record in &mut library {
                if let Some(agent) = &record.agent {
                    record.agent = Some(upgrade_legacy_builtin(agent));
                }
            }
            Ok(library)
        }
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(Vec::new()),
        Err(e) => Err(format!(
            "Cannot read template library {}: {e}",
            path.display()
        )),
    }
}

struct ResolvedAdditionalWorkspace {
    host: PathBuf,
    target: Option<String>,
    read_only: bool,
}

fn resolve_additional_workspaces(
    mounts: &[WorkspaceMount],
) -> Result<Vec<ResolvedAdditionalWorkspace>, String> {
    let mut resolved = Vec::with_capacity(mounts.len());
    for mount in mounts {
        let host = workspace_path(mount.path.trim())?;
        let target = mount
            .target
            .as_deref()
            .map(str::trim)
            .filter(|value| !value.is_empty())
            .map(|value| {
                validate_additional_target(value)?;
                Ok::<_, String>(value.to_string())
            })
            .transpose()?;
        resolved.push(ResolvedAdditionalWorkspace {
            host,
            target,
            read_only: mount.read_only,
        });
    }
    Ok(resolved)
}

fn ensure_outside_all(
    path: &Path,
    workspace: Option<&Path>,
    additional: &[ResolvedAdditionalWorkspace],
) -> Result<(), String> {
    if let Some(workspace) = workspace {
        ensure_outside(path, workspace)?;
    }
    for mount in additional {
        ensure_outside(path, &mount.host)?;
    }
    Ok(())
}

/// Writes the library index; the caller decides what a failure means for the
/// template it was changing.
fn commit_library(root: &Path, library: &[TemplateRecord]) -> Result<(), String> {
    write_json(&root.join("templates.json"), library)
}

pub fn save_template(root: &Path, request: SaveTemplateRequest) -> Result<SavedTemplate, String> {
    save_template_with(root, request, commit_library)
}

/// The commit is a parameter so tests can fail it deterministically instead of
/// depending on the test user's file permissions.
pub(super) fn save_template_with(
    root: &Path,
    request: SaveTemplateRequest,
    mut write_library: impl FnMut(&Path, &[TemplateRecord]) -> Result<(), String>,
) -> Result<SavedTemplate, String> {
    let _guard = LIBRARY.lock().map_err(|e| e.to_string())?;
    // An empty workspace means a mountless sandbox, isolated from the host
    // file system. Library-owned files live in Sandy's app-data directory, so
    // the outside-workspace checks only apply to real workspace mounts.
    let workspace = if request.workspace.trim().is_empty() {
        None
    } else {
        Some(workspace_path(&request.workspace)?)
    };
    let additional = resolve_additional_workspaces(&request.additional_workspaces)?;
    let environment = build_environment(&request, workspace.as_deref(), &additional)?;
    let content = environment
        .to_yaml()
        .map_err(|e| format!("Cannot encode environment YAML: {e}"))?;
    let id = unique_id();
    // Library-owned saves create templates/<id>/ before the file exists, so a
    // failure must remove that directory too; custom locations have none.
    let library_owned = request.save_path.is_none();
    let mut library = records(root)?;
    let path = if let Some(path) = &request.save_path {
        let path = PathBuf::from(path);
        if !path.is_absolute() {
            return Err("Choose an absolute template file path".into());
        }
        let parent = path
            .parent()
            .ok_or("Template path has no parent directory")?;
        // Custom locations must exist; canonicalize the parent before checking symlink escapes.
        let parent = canonicalize(parent)
            .map_err(|e| format!("Template directory {}: {e}", parent.display()))?;
        parent.join(path.file_name().ok_or("Choose a template filename")?)
    } else {
        let directory = root.join("templates").join(&id);
        // Check the existing ancestor before creating the directory in a workspace.
        let mut ancestor = directory.as_path();
        while !ancestor.exists() {
            ancestor = ancestor
                .parent()
                .ok_or("Template directory has no existing parent")?;
        }
        ensure_outside_all(&canonicalize(ancestor)?, workspace.as_deref(), &additional)?;
        std::fs::create_dir_all(&directory).map_err(|e| format!("{}: {e}", directory.display()))?;
        canonicalize(directory)?.join("sbxenv.yaml")
    };
    ensure_outside_all(&path, workspace.as_deref(), &additional)?;
    // Even a library-owned path isn't overwritten: each Save creates a new reusable template.
    let mut file = std::fs::OpenOptions::new()
        .create_new(true)
        .write(true)
        .open(&path)
        .map_err(|e| {
            format!(
                "Cannot save {} (existing files are never overwritten): {e}",
                path.display()
            )
        })?;
    if let Err(error) = file
        .write_all(content.as_bytes())
        .and_then(|_| file.sync_all())
    {
        // Windows cannot remove a file that is still open, so close it before
        // cleaning up the partial save.
        drop(file);
        discard_saved(&path, library_owned);
        return Err(format!("Cannot write {}: {error}", path.display()));
    }
    drop(file);
    let record = TemplateRecord {
        id: id.clone(),
        path: path_string(&path)?,
        source: TemplateSource::Managed,
        agent: Some(request.agent),
        mixins: request.mixins,
    };
    library.push(record.clone());
    if let Err(error) = write_library(root, &library) {
        discard_saved(&path, library_owned);
        return Err(format!("Template library could not be saved: {error}"));
    }
    Ok(summary(&record, &environment, content))
}

/// Removes a file whose save failed, and the per-template directory a
/// library-owned save created for it before the file was written.
fn discard_saved(path: &Path, library_owned: bool) {
    let _ = std::fs::remove_file(path);
    if library_owned && let Some(directory) = path.parent() {
        // A directory that still holds anything else is left alone.
        let _ = std::fs::remove_dir(directory);
    }
}

/// Link an existing local `sbxenv.yaml` file into the templates library without
/// copying or editing the file. Relative paths inside the file stay intact and
/// resolve against the file's directory when launched.
pub fn add_local_template(root: &Path, path: &str) -> Result<SavedTemplate, String> {
    let _guard = LIBRARY.lock().map_err(|e| e.to_string())?;
    let trimmed = path.trim();
    if trimmed.is_empty() || !Path::new(trimmed).is_absolute() {
        return Err("Choose an absolute path to a local environment file".into());
    }
    let canonical =
        canonicalize(trimmed).map_err(|e| format!("Environment file {trimmed}: {e}"))?;
    if !canonical.is_file() {
        return Err(format!(
            "Environment file {} is not a regular file",
            canonical.display()
        ));
    }
    let canonical_str = path_string(&canonical)?;
    let mut library = records(root)?;
    if library.iter().any(|record| {
        record.path == canonical_str
            || canonicalize(&record.path).is_ok_and(|existing| existing == canonical)
    }) {
        return Err(format!(
            "Environment file {} is already in your templates library",
            canonical.display()
        ));
    }
    let content = read_template_file(&canonical_str)?;
    let environment = parse_environment_file(&canonical_str, &content)?;
    validate_local_environment(&canonical, &environment)?;
    let record = TemplateRecord {
        id: unique_id(),
        path: canonical_str,
        source: TemplateSource::LocalFile,
        agent: None,
        mixins: Vec::new(),
    };
    library.push(record.clone());
    commit_library(root, &library)
        .map_err(|error| format!("Template library could not be saved: {error}"))?;
    Ok(summary(&record, &environment, content))
}

fn validate_local_environment(path: &Path, environment: &Environment) -> Result<(), String> {
    if environment.schema_version != "1" {
        return Err(format!(
            "{}: unsupported environment schemaVersion {:?}; expected \"1\"",
            path.display(),
            environment.schema_version
        ));
    }
    if environment.agent_name().trim().is_empty() {
        return Err(format!(
            "{}: environment file must declare an agent",
            path.display()
        ));
    }
    if !environment.name.trim().is_empty() {
        validate_name(environment.name.trim())?;
    }
    Ok(())
}

/// Derive a valid default template/sandbox name when a user-authored local
/// environment file omits `name:`, matching `sbx`'s `<agent>-<directory>` rule.
fn derived_template_name(environment: &Environment, path: &Path) -> String {
    if !environment.name.trim().is_empty() {
        return environment.name.trim().to_string();
    }
    let dir_part = path
        .parent()
        .and_then(Path::file_name)
        .and_then(|name| name.to_str())
        .or_else(|| path.file_stem().and_then(|stem| stem.to_str()))
        .unwrap_or("environment");
    let raw = format!("{}-{dir_part}", environment.agent_name());
    let mut sanitized = String::new();
    let mut last_hyphen = false;
    for byte in raw.bytes() {
        if byte.is_ascii_alphanumeric() || b"_.-".contains(&byte) {
            if sanitized.is_empty() && !byte.is_ascii_alphanumeric() {
                continue;
            }
            sanitized.push(byte as char);
            last_hyphen = false;
        } else if !sanitized.is_empty() && !last_hyphen {
            sanitized.push('-');
            last_hyphen = true;
        }
    }
    let trimmed = sanitized.trim_end_matches('-');
    let capped: String = trimmed.chars().take(128).collect();
    if capped.is_empty() {
        "local-template".into()
    } else {
        capped
    }
}

fn wizard_editable(record: &TemplateRecord, environment: &Environment, content: &str) -> bool {
    record.agent.is_some()
        && environment.mounts.is_empty()
        && environment.lifecycle == mcp_lifecycle(&environment.mcp_servers())
        && environment
            .workspace
            .as_ref()
            .is_none_or(|ws| Path::new(&ws.path()).is_absolute())
        && environment
            .additional_workspaces
            .iter()
            .all(|ws| Path::new(&ws.host_path()).is_absolute())
        && !content.replace("$${{", "").contains("${{")
        && environment.round_trips(content)
}

fn summary(record: &TemplateRecord, environment: &Environment, content: String) -> SavedTemplate {
    SavedTemplate {
        id: record.id.clone(),
        name: derived_template_name(environment, Path::new(&record.path)),
        path: record.path.clone(),
        source: record.source,
        agent: environment.agent_name(),
        workspace: environment
            .workspace
            .as_ref()
            .map(Workspace::path)
            .unwrap_or_default(),
        workspace_clone: environment
            .workspace
            .as_ref()
            .is_some_and(Workspace::is_clone),
        additional_workspaces: environment
            .additional_workspaces
            .iter()
            .map(|mount| WorkspaceMount {
                path: mount.host_path(),
                target: mount.target_path(),
                read_only: mount.read_only,
            })
            .collect(),
        mcp_servers: environment.mcp_servers(),
        kit_version: record.agent.as_ref().map(|agent| agent.schema_version),
        wizard_editable: wizard_editable(record, environment, &content),
        kit_mounts: environment.mount_paths().collect(),
        content,
    }
}

/// Reads the saved file and decodes it without checking it against the
/// recorded kits: the templates list must show manually edited files instead
/// of hiding them as warnings. Launch and editing go through read_template,
/// which validates the decoded environment strictly.
pub(super) fn parse_template(
    record: &TemplateRecord,
) -> Result<(SavedTemplate, Environment), String> {
    let content = read_file(record)?;
    parse_content(record, content)
}

fn read_file(record: &TemplateRecord) -> Result<String, String> {
    read_template_file(&record.path)
}

/// A staged body is as author-controlled as the file it replaces, so it is read
/// through the same cap before it is parsed.
fn read_staged(staged: &Path) -> Option<String> {
    read_bounded_file(staged.to_str()?).ok()
}

fn parse_content(
    record: &TemplateRecord,
    content: String,
) -> Result<(SavedTemplate, Environment), String> {
    let environment = parse_environment_file(&record.path, &content)?;
    Ok((summary(record, &environment, content), environment))
}

/// Reads the body an edit must see: a two-file commit cannot be atomic, so the
/// record is written before the template file and a body staged next to the file
/// is the committed one. A crash between the two leaves that staged body behind;
/// installing it here means the pair a reader observes is the pair the record
/// describes. A staged body the record does not describe belongs to an edit that
/// never committed, so it is dropped and the previous file stays authoritative.
fn resolve_content(record: &TemplateRecord) -> Result<String, String> {
    let staged = staged_path(Path::new(&record.path), &record.id);
    // Only a regular file staged by an update is read: a link or directory at
    // that name was not written by Sandy and is left alone.
    let staged_is_file =
        std::fs::symlink_metadata(&staged).is_ok_and(|metadata| metadata.file_type().is_file());
    if !staged_is_file {
        return read_file(record);
    }
    let Some(text) = read_staged(&staged) else {
        return read_file(record);
    };
    match (record.source, record.agent.as_ref()) {
        (TemplateSource::Managed, Some(agent)) => {
            // A staged body must clear the same bound the file itself is read
            // under; one that does not was not written by a successful update,
            // so it is dropped and the previous file stays authoritative.
            let Ok(environment) = parse_environment_file(&record.path, &text) else {
                let _ = std::fs::remove_file(&staged);
                return read_file(record);
            };
            let expected = selected(agent, &record.mixins);
            if !kits_match(&expected, &environment) {
                let _ = std::fs::remove_file(&staged);
                return read_file(record);
            }
        }
        // The YAML editor can stage a body for a managed template whose wizard
        // metadata was cleared by the same edit, and for a linked local file.
        // Their records carry no kit selection to compare, so a bounded body
        // that still passes local validation is the committed one.
        (TemplateSource::Managed, None) | (TemplateSource::LocalFile, _) => {
            let Ok(environment) = parse_environment_file(&record.path, &text) else {
                let _ = std::fs::remove_file(&staged);
                return read_file(record);
            };
            if validate_local_environment(Path::new(&record.path), &environment).is_err() {
                let _ = std::fs::remove_file(&staged);
                return read_file(record);
            }
        }
    }
    // The staged body is the committed one even if installing it fails now
    // (a directory that became read-only, say), so it is what the caller sees.
    let _ = std::fs::rename(&staged, &record.path);
    Ok(text)
}

/// Whether the file lists exactly the recorded kit sources, in order. The
/// record's metadata is what validates compatibility, so a file listing
/// anything else cannot be paired with it.
fn kits_match(expected: &[&KitOption], environment: &Environment) -> bool {
    environment
        .kits
        .iter()
        .map(KitEntry::source)
        .eq(expected.iter().map(|kit| kit.source.as_str()))
}

/// Templates are a few KiB of user-editable YAML. This cap only stops a
/// runaway or hostile file from being read and parsed at all; it is far above
/// a real template because a pinned kit argument value can be megabytes.
pub(super) const MAX_TEMPLATE_BYTES: u64 = 16 * 1024 * 1024;

/// `serde_yaml_ng`/libyaml rejects deeply nested flow collections in
/// superlinear time: a 100 KB file of `[` takes about 35 seconds before it
/// fails, and 6,250 openers take about 200 ms in a debug build. Flow depth is
/// what the scanner tracks per token, and counting every `[` and `{` byte —
/// including ones inside quoted scalars, comments, and block scalars, with
/// closers ignored — is a strict upper bound on that depth, so a closer hidden
/// in a `"` or a comment cannot cancel a real opener. 4,096 keeps a small
/// hostile file's worst case near 0.1 s. Real templates contain a handful;
/// the limit leaves room for argument values that contain some brackets.
pub(super) const MAX_TEMPLATE_FLOW_OPENERS: usize = 4096;

/// The scanner walks the flow stack for every token, so its work grows with
/// the file length too: a large document can keep a moderate depth open for
/// many tokens and stay slow while passing the opener count. 128 MiB equals
/// the worst case the kit-descriptor limits already allow (128 KiB times 1,000
/// openers), which bounds a template parse to well under a second in a debug
/// build. A multi-megabyte template therefore has room for only a few flow
/// collections; a single large pinned value contains none.
const MAX_TEMPLATE_FLOW_WORK: usize = 128 * 1024 * 1024;

/// Alias expansion replays an anchored subtree, so a small file can make the
/// typed deserializer materialize far more than its own bytes. The budget
/// matches the kit-descriptor guard. A large pinned value is a single node, so
/// the node limit only constrains alias-amplified documents, and the scalar
/// budget allows one full-size value while refusing a fan-out that multiplies
/// it.
const MAX_TEMPLATE_NODES: usize = 100_000;
const MAX_TEMPLATE_EXPANDED_BYTES: usize = MAX_TEMPLATE_BYTES as usize;

const TEMPLATE_LIMITS: yaml::Limits = yaml::Limits {
    bytes: MAX_TEMPLATE_BYTES as usize,
    flow_openers: MAX_TEMPLATE_FLOW_OPENERS,
    flow_work: MAX_TEMPLATE_FLOW_WORK,
};

fn read_template_file(path: &str) -> Result<String, String> {
    let metadata = std::fs::metadata(path).map_err(|e| format!("{path}: {e}"))?;
    if metadata.len() > MAX_TEMPLATE_BYTES {
        return Err(format!(
            "{path}: template file is {} bytes; the limit is {MAX_TEMPLATE_BYTES} bytes",
            metadata.len()
        ));
    }
    read_bounded_file(path)
}

/// The metadata check can race with a file that grows before it is opened, so
/// the read itself stops one byte past the cap and rejects that byte.
pub(super) fn read_bounded_file(path: &str) -> Result<String, String> {
    let mut file = std::fs::File::open(path)
        .map_err(|e| format!("{path}: {e}"))?
        .take(MAX_TEMPLATE_BYTES + 1);
    let mut bytes = Vec::new();
    file.read_to_end(&mut bytes)
        .map_err(|e| format!("{path}: {e}"))?;
    if bytes.len() as u64 > MAX_TEMPLATE_BYTES {
        return Err(format!(
            "{path}: template file is larger than {MAX_TEMPLATE_BYTES} bytes"
        ));
    }
    String::from_utf8(bytes).map_err(|e| format!("{path}: {e}"))
}

/// The library lists every saved or linked file, so a file this parser refuses
/// becomes a warning that names it instead of stalling the whole page.
fn parse_environment_file(path: &str, content: &str) -> Result<Environment, String> {
    check_template_content(path, content)?;
    Environment::from_yaml(content)
        .map_err(|error| format!("{path}: invalid environment YAML: {error}"))
}

fn check_template_content(path: &str, content: &str) -> Result<(), String> {
    yaml::check_text(content, &TEMPLATE_LIMITS)
        .and_then(|()| {
            if content.contains('*') {
                yaml::check_expanded_size(
                    content,
                    MAX_TEMPLATE_NODES,
                    MAX_TEMPLATE_EXPANDED_BYTES,
                )
            } else {
                // Without a '*' there can be no alias, and a document cannot
                // expand beyond its own bytes.
                Ok(())
            }
        })
        .map_err(|error| {
            format!(
                "{path}: template file {error}; reduce the file size or replace deeply nested flow collections and aliases with plain values before using it as a template"
            )
        })
}

pub(super) fn read_template(
    record: &TemplateRecord,
) -> Result<(SavedTemplate, Environment), String> {
    let (template, environment) = parse_content(record, resolve_content(record)?)?;
    if record.source == TemplateSource::LocalFile {
        validate_local_environment(Path::new(&record.path), &environment)?;
        return Ok((template, environment));
    }
    let Some(agent) = record.agent.as_ref() else {
        validate_local_environment(Path::new(&record.path), &environment)?;
        return Ok((template, environment));
    };
    validate_selection(agent, &record.mixins)?;
    validate_name(&template.name)?;
    if environment.schema_version != "1" || environment.agent_name() != agent.name {
        return Err(format!(
            "{}: environment schema or agent changed; save a new template with the selected kits",
            record.path
        ));
    }
    let expected = selected(agent, &record.mixins);
    if !kits_match(&expected, &environment) {
        return Err(format!(
            "{}: kit sources changed on disk; save a new template to validate their metadata and compatibility",
            record.path
        ));
    }
    for (entry, kit) in environment.kits.iter().zip(&expected) {
        validate_arguments(kit, &entry.arguments())?;
    }
    Ok((template, environment))
}

pub fn list_templates(root: &Path) -> Result<Vec<SavedTemplate>, String> {
    read_library(root).map(|(templates, _)| templates)
}

/// Everything the edit wizard needs: the template's summary plus the exact
/// kit metadata (arguments, descriptions, compatibility) recorded at save
/// time, matched against the YAML's kit sources. Unlike the templates list,
/// editing validates the file strictly: the wizard cannot prefill from a
/// file whose kits no longer match the recorded metadata.
pub fn read_template_details(root: &Path, id: &str) -> Result<TemplateDetails, String> {
    let _guard = LIBRARY.lock().map_err(|e| e.to_string())?;
    let library = records(root)?;
    let record = library
        .iter()
        .find(|record| record.id == id)
        .ok_or("Unknown saved template")?;
    if record.source == TemplateSource::LocalFile {
        return Err(
            "Linked local environment files cannot be edited in Sandy; edit the file directly on disk"
                .into(),
        );
    }
    let (template, environment) = read_template(record)?;
    let agent = record
        .agent
        .as_ref()
        .filter(|_| template.wizard_editable)
        .ok_or("This template has custom YAML settings. Edit it in Advanced.")?;
    let expected = selected(agent, &record.mixins);
    let mut arguments: BTreeMap<String, BTreeMap<String, String>> = BTreeMap::new();
    for (kit, entry) in expected.iter().zip(&environment.kits) {
        arguments.insert(kit.id.clone(), entry.arguments());
    }
    Ok(TemplateDetails {
        template,
        agent: agent.clone(),
        mixins: record.mixins.clone(),
        arguments,
    })
}

/// Resolves the template file without following a final symlink. A link's
/// name can sit outside the workspace while its target is anywhere, so an
/// updated template is refused rather than followed or replaced. Canonicalizing
/// the parent makes both the workspace check and the later rename use the
/// directory that really holds the file.
fn update_path(path: &Path) -> Result<(PathBuf, std::fs::Permissions), String> {
    let metadata = std::fs::symlink_metadata(path)
        .map_err(|e| format!("Cannot update {}: {e}", path.display()))?;
    if metadata.file_type().is_symlink() {
        return Err(format!(
            "Cannot update {}: the template file is a symlink; save a new template instead",
            path.display()
        ));
    }
    if !metadata.is_file() {
        return Err(format!(
            "Cannot update {}: the template path is not a regular file",
            path.display()
        ));
    }
    let parent = path
        .parent()
        .ok_or_else(|| format!("Template path has no parent directory: {}", path.display()))?;
    let parent = canonicalize(parent)
        .map_err(|e| format!("Template directory {}: {e}", parent.display()))?;
    let name = path
        .file_name()
        .ok_or_else(|| format!("Choose a template filename: {}", path.display()))?;
    Ok((parent.join(name), metadata.permissions()))
}

/// Starts the temporary template owner-only, so a briefly existing empty file
/// is never readable by other users while its recorded mode is applied.
fn create_private(options: &mut std::fs::OpenOptions) {
    #[cfg(unix)]
    {
        use std::os::unix::fs::OpenOptionsExt;
        options.mode(0o600);
    }
    #[cfg(not(unix))]
    let _ = options;
}

/// Where an update stages the body it is about to install. The name is derived
/// from the record id, so a reader that has only the record can find a body an
/// interrupted update left behind.
pub(super) fn staged_path(path: &Path, id: &str) -> PathBuf {
    path.with_file_name(format!(".{id}.pending"))
}

fn discard_staged(path: &Path, id: &str) {
    let _ = std::fs::remove_file(staged_path(path, id));
}

/// A fully written template body waiting beside its destination. Writing the
/// library record first makes that commit the point where an edit becomes
/// visible, so the body has to exist on disk before the record is written and
/// must not replace the file until it is. A rename replaces the directory entry
/// itself, so installing the body can never truncate a target reached through a
/// link planted after the caller's checks. The recorded mode is applied through
/// the open handle: a path-based chmod could follow a symlink planted at the
/// staged name.
pub(super) struct StagedTemplate {
    path: PathBuf,
    staged: PathBuf,
    /// Set once the record names this body. The staged file is then the recovery
    /// log for an install that failed or was interrupted, so it must survive.
    recorded: bool,
}

impl StagedTemplate {
    pub(super) fn write(
        path: &Path,
        id: &str,
        content: &str,
        permissions: std::fs::Permissions,
    ) -> Result<Self, String> {
        let staged = staged_path(path, id);
        // A staged body only survives a crash or a failed install; this edit
        // supersedes it.
        let _ = std::fs::remove_file(&staged);
        let result: Result<(), String> = (|| {
            let mut options = std::fs::OpenOptions::new();
            options.write(true).create_new(true);
            create_private(&mut options);
            let mut file = options
                .open(&staged)
                .map_err(|e| format!("Cannot update {}: {e}", path.display()))?;
            file.set_permissions(permissions)
                .map_err(|e| format!("Cannot update {}: {e}", path.display()))?;
            file.write_all(content.as_bytes())
                .and_then(|_| file.sync_all())
                .map_err(|e| format!("Cannot write {}: {e}", path.display()))?;
            drop(file);
            Ok(())
        })();
        if let Err(error) = result {
            let _ = std::fs::remove_file(&staged);
            return Err(error);
        }
        Ok(Self {
            path: path.to_path_buf(),
            staged,
            recorded: false,
        })
    }

    /// Compares the destination with the body the caller edited. The check runs
    /// after the staged body is durable and before the record is written, so a
    /// concurrent external edit is refused with nothing committed.
    pub(super) fn verify_unchanged(&self, expected_content: &str) -> Result<(), String> {
        if std::fs::read(&self.path)
            .map_err(|e| format!("Cannot update {}: {e}", self.path.display()))?
            != expected_content.as_bytes()
        {
            return Err("The template changed on disk. Copy your draft, then return to Templates and refresh before reapplying your edits.".into());
        }
        Ok(())
    }

    pub(super) fn install(mut self) -> Result<(), String> {
        // The record already names this body: a failed rename has to leave it in
        // place for the next read to install.
        self.recorded = true;
        std::fs::rename(&self.staged, &self.path)
            .map_err(|e| format!("Cannot update {}: {e}", self.path.display()))
    }
}

impl Drop for StagedTemplate {
    fn drop(&mut self) {
        if !self.recorded {
            let _ = std::fs::remove_file(&self.staged);
        }
    }
}

/// Rewrites the saved file and its library record in place. The file location
/// never moves: launches may have written snapshots next to it, and moving a
/// custom-located file out from under the user would be surprising.
pub fn update_template(
    root: &Path,
    id: &str,
    request: UpdateTemplateRequest,
) -> Result<SavedTemplate, String> {
    update_template_with(root, id, request, commit_library)
}

/// The commit is a parameter so tests can fail it deterministically instead of
/// depending on the test user's file permissions.
pub(super) fn update_template_with(
    root: &Path,
    id: &str,
    request: UpdateTemplateRequest,
    mut write_library: impl FnMut(&Path, &[TemplateRecord]) -> Result<(), String>,
) -> Result<SavedTemplate, String> {
    let _guard = LIBRARY.lock().map_err(|e| e.to_string())?;
    let mut library = records(root)?;
    let previous_library = library.clone();
    let index = library
        .iter()
        .position(|record| record.id == id)
        .ok_or("Unknown saved template")?;
    let record = library.remove(index);
    if record.source == TemplateSource::LocalFile {
        return Err(
            "Linked local environment files cannot be edited in Sandy; edit the file directly on disk"
                .into(),
        );
    }
    let save = SaveTemplateRequest {
        name: request.name,
        workspace: request.workspace,
        workspace_clone: request.workspace_clone,
        additional_workspaces: request.additional_workspaces,
        mcp_servers: request.mcp_servers,
        agent: request.agent,
        mixins: request.mixins,
        arguments: request.arguments,
        // Only file placement uses save_path; updating rewrites the existing
        // file via its record instead.
        save_path: None,
    };
    let workspace = if save.workspace.trim().is_empty() {
        None
    } else {
        Some(workspace_path(&save.workspace)?)
    };
    let additional = resolve_additional_workspaces(&save.additional_workspaces)?;
    let (path, permissions) = update_path(Path::new(&record.path))?;
    // A new workspace must not swallow the existing template file, exactly
    // like saving a template into a workspace. Check the resolved path: a
    // symlinked parent directory can point into a workspace while the
    // recorded path string stays outside it.
    ensure_outside_all(&path, workspace.as_deref(), &additional)?;
    // The file may have gained advanced settings since the wizard opened.
    let (previous, _) = read_template(&record)?;
    if !previous.wizard_editable {
        return Err("This template has custom YAML settings. Edit it in Advanced.".into());
    }
    let environment = build_environment(&save, workspace.as_deref(), &additional)?;
    let content = environment
        .to_yaml()
        .map_err(|e| format!("Cannot encode environment YAML: {e}"))?;
    // The record write is this edit's commit point, so the body is staged beside
    // the file first and installed only once the record names it. A failure
    // before that commit leaves the previous file and record paired.
    let staged = StagedTemplate::write(&path, id, &content, permissions)?;
    staged.verify_unchanged(&previous.content)?;
    let updated = TemplateRecord {
        id: record.id,
        path: record.path,
        source: TemplateSource::Managed,
        agent: Some(save.agent),
        mixins: save.mixins,
    };
    library.insert(index, updated.clone());
    if let Err(error) = write_library(root, &library) {
        // Dropping `staged` discards the body the record never named.
        return Err(format!(
            "Template library could not be saved: {error}; the template file {} and its library record were left unchanged",
            path.display()
        ));
    }
    if let Err(error) = staged.install() {
        return Err(match write_library(root, &previous_library) {
            Ok(()) => {
                // The previous record is back, so nothing names the staged body.
                discard_staged(&path, id);
                format!("{error}; the template file and its library record were left unchanged")
            }
            Err(restore) => format!(
                "{error}; the library record holds the new selection and the staged template file completes it the next time the template is read, but restoring the previous record also failed: {restore}"
            ),
        });
    }
    Ok(summary(&updated, &environment, content))
}

fn matches_recorded_kits(record: &TemplateRecord, environment: &Environment) -> bool {
    let Some(agent) = record.agent.as_ref() else {
        return false;
    };
    if environment.agent_name() != agent.name {
        return false;
    }
    let expected = selected(agent, &record.mixins);
    if environment
        .kits
        .iter()
        .map(KitEntry::source)
        .ne(expected.iter().map(|kit| kit.source.as_str()))
    {
        return false;
    }
    environment
        .kits
        .iter()
        .zip(expected)
        .all(|(entry, kit)| validate_arguments(kit, &entry.arguments()).is_ok())
}

fn ensure_outside_existing_workspace(template_path: &Path, candidate: &str) -> Result<(), String> {
    let trimmed = candidate.trim();
    if trimmed.is_empty() || trimmed.contains("${{") || !Path::new(trimmed).is_absolute() {
        return Ok(());
    }
    if let Ok(canonical) = canonicalize(trimmed)
        && canonical.is_dir()
    {
        ensure_outside(template_path, &canonical)?;
    }
    Ok(())
}

/// Persists direct YAML edits in place for either a managed template or a
/// linked local environment file, refusing symlinks and writing atomically.
/// When a managed template's `agent` or `kits` diverge from the wizard's
/// recorded metadata, the stale wizard metadata is cleared so launching uses
/// the edited YAML directly instead of failing with a drift error.
pub fn update_template_yaml(
    root: &Path,
    id: &str,
    content: &str,
    expected_content: &str,
) -> Result<SavedTemplate, String> {
    update_template_yaml_with(root, id, content, expected_content, commit_library)
}

/// The same commit-point discipline as the wizard update: the edited body is
/// staged beside the file, the record is written, and only then does the body
/// replace the template. The commit is a parameter so tests can fail it
/// deterministically.
pub(super) fn update_template_yaml_with(
    root: &Path,
    id: &str,
    content: &str,
    expected_content: &str,
    mut write_library: impl FnMut(&Path, &[TemplateRecord]) -> Result<(), String>,
) -> Result<SavedTemplate, String> {
    let _guard = LIBRARY.lock().map_err(|e| e.to_string())?;
    let mut library = records(root)?;
    let previous_library = library.clone();
    let index = library
        .iter()
        .position(|record| record.id == id)
        .ok_or("Unknown saved template")?;
    let mut record = library[index].clone();
    let environment = parse_environment_file(&record.path, content)?;
    validate_local_environment(Path::new(&record.path), &environment)?;
    let (path, permissions) = update_path(Path::new(&record.path))?;
    if let Some(workspace) = environment.workspace.as_ref() {
        ensure_outside_existing_workspace(&path, &workspace.path())?;
    }
    for extra in &environment.additional_workspaces {
        ensure_outside_existing_workspace(&path, &extra.host_path())?;
        if let Some(target) = extra.target_path()
            && !target.trim().is_empty()
            && !target.contains("${{")
        {
            validate_additional_target(target.trim())?;
        }
    }
    for host in environment.mount_paths() {
        ensure_outside_existing_workspace(&path, &host)?;
    }
    let staged = StagedTemplate::write(&path, id, content, permissions)?;
    staged.verify_unchanged(expected_content)?;
    if record.source == TemplateSource::Managed
        && record.agent.is_some()
        && !matches_recorded_kits(&record, &environment)
    {
        record.agent = None;
        record.mixins.clear();
    }
    library[index] = record.clone();
    if let Err(error) = write_library(root, &library) {
        return Err(format!(
            "Template library could not be saved: {error}; the template file {} and its library record were left unchanged",
            path.display()
        ));
    }
    if let Err(error) = staged.install() {
        return Err(match write_library(root, &previous_library) {
            Ok(()) => {
                // The previous record is back, so nothing names the staged body.
                discard_staged(&path, id);
                format!("{error}; the template file and its library record were left unchanged")
            }
            Err(restore) => format!(
                "{error}; the library record holds the edited YAML and the staged template file completes it the next time the template is read, but restoring the previous record also failed: {restore}"
            ),
        });
    }
    Ok(summary(&record, &environment, content.to_string()))
}

/// Removes a saved template: its file and the library record for managed
/// templates, or only the library record for linked local environment files
/// (leaving the user's file untouched on disk). Sandboxes created from the
/// template keep their own copies of the environment.
pub fn delete_template(root: &Path, id: &str) -> Result<(), String> {
    let _guard = LIBRARY.lock().map_err(|e| e.to_string())?;
    let mut library = records(root)?;
    let index = library
        .iter()
        .position(|record| record.id == id)
        .ok_or("Unknown saved template")?;
    let record = library.remove(index);
    if record.source == TemplateSource::Managed {
        // A staged body left by an interrupted update sits next to the file and
        // would keep the library-owned folder from being removed.
        discard_staged(Path::new(&record.path), &record.id);
        // The template file is deleted wherever it lives. A missing file is
        // already gone: deleting the stale record still helps.
        match std::fs::remove_file(&record.path) {
            Ok(()) => {
                // Library-owned templates live in an empty templates/<id>/ folder;
                // custom locations never have one, and remove_dir keeps files.
                let _ = std::fs::remove_dir(root.join("templates").join(&record.id));
            }
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => {}
            Err(e) => return Err(format!("Cannot delete {}: {e}", record.path)),
        }
    }
    commit_library(root, &library)
        .map_err(|error| format!("Template library could not be saved: {error}"))
}

/// Companion to list_templates: report stale files without hiding readable ones.
pub fn template_warnings(root: &Path) -> Result<Vec<String>, String> {
    read_library(root).map(|(_, warnings)| warnings)
}

fn read_library(root: &Path) -> Result<(Vec<SavedTemplate>, Vec<String>), String> {
    let records = {
        let _guard = LIBRARY.lock().map_err(|e| e.to_string())?;
        records(root)?
    };
    let mut templates = Vec::new();
    let mut warnings = Vec::new();
    for record in records {
        // Only a file that cannot be read or decoded is a warning. An edited
        // but valid environment stays listed; launch and editing surface any
        // drift from the recorded kits when the template is actually used.
        match parse_template(&record) {
            Ok((template, _)) => templates.push(template),
            Err(error) => warnings.push(error),
        }
    }
    Ok((templates, warnings))
}

fn build_environment(
    request: &SaveTemplateRequest,
    workspace: Option<&Path>,
    additional: &[ResolvedAdditionalWorkspace],
) -> Result<Environment, String> {
    validate_name(&request.name)?;
    validate_mcp_servers(&request.mcp_servers)?;
    validate_selection(&request.agent, &request.mixins)?;
    let all: Vec<_> = std::iter::once(&request.agent)
        .chain(&request.mixins)
        .collect();
    for id in request.arguments.keys() {
        if !all.iter().any(|kit| &kit.id == id) {
            return Err(format!("Arguments reference an unselected kit: {id}"));
        }
    }
    for kit in &all {
        validate_arguments(
            kit,
            request.arguments.get(&kit.id).unwrap_or(&BTreeMap::new()),
        )?;
    }
    if builtin(&request.agent)
        && request
            .arguments
            .get(&request.agent.id)
            .is_some_and(|a| !a.is_empty())
    {
        return Err("Built-in agent shortcuts cannot pin kit arguments in an environment file; select a custom agent kit instead".into());
    }
    let kits = selected(&request.agent, &request.mixins)
        .iter()
        .map(|kit| {
            let supplied = request.arguments.get(&kit.id).cloned().unwrap_or_default();
            let source = escape(&kit.source);
            if supplied.is_empty() {
                KitEntry::Source(source)
            } else {
                KitEntry::WithArgs {
                    source,
                    args: supplied.into_iter().map(|(k, v)| (k, escape(&v))).collect(),
                }
            }
        })
        .collect();
    // Custom v2 agents register their descriptor name from kits, just like v3 workloads.
    // An absent workspace creates a mountless sandbox, isolated from the host.
    let workspace = match workspace {
        Some(workspace) => {
            let escaped = escape(&path_string(workspace)?);
            if request.workspace_clone {
                Some(Workspace::Object {
                    path: escaped,
                    clone: true,
                })
            } else {
                Some(Workspace::Path(escaped))
            }
        }
        None => None,
    };
    let additional_workspaces = additional
        .iter()
        .map(|mount| {
            Ok::<_, String>(AdditionalWorkspace {
                path: escape(&path_string(&mount.host)?),
                target: mount.target.as_deref().map(escape),
                read_only: mount.read_only,
            })
        })
        .collect::<Result<Vec<_>, _>>()?;
    // Agent names and kit sources can come from remote kit descriptors, and
    // `sbx` interpolates `${{ … }}` in the values of an environment file, so
    // those fields get the same escape as workspace paths and kit arguments.
    // Argument names are interleaved with values in YAML and are not
    // interpolated by sbx, so they stay raw.
    Ok(Environment {
        schema_version: "1".into(),
        name: request.name.clone(),
        agent: escape(&request.agent.name),
        workspace,
        additional_workspaces,
        mounts: BTreeMap::new(),
        kits,
        lifecycle: mcp_lifecycle(&request.mcp_servers),
    })
}
