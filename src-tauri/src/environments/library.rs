//! The persisted template library: saving, listing, and validating environment templates against their selected kits.

use std::collections::BTreeMap;
use std::io::{Read, Write};
use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};

use crate::catalog::KitOption;
use crate::storage::{unique_id, write_json};

use super::LIBRARY;
use super::credentials::{TemplateCredential, resolve_template_credentials};
use super::validation::{
    builtin, canonicalize, ensure_outside, path_string, selected, upgrade_legacy_builtin,
    validate_additional_target, validate_arguments, validate_mcp_servers, validate_name,
    validate_selection, workspace_path,
};
use sandy_external::environment::{
    AdditionalWorkspace, Environment, KitEntry, MAX_ENVIRONMENT_BYTES, Workspace, escape,
    mcp_lifecycle,
};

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
    #[serde(default)]
    pub credentials: Vec<TemplateCredential>,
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

/// Everything the editor needs to prefill the wizard: the saved summary, the full kit metadata behind it, and the arguments already pinned in the file.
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
            // The single read path upgrades pre-sbx-0.51.0 built-in records in memory: templates.json is left untouched, and the rest of the library only ever sees v3 built-ins.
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

pub fn save_template(root: &Path, request: SaveTemplateRequest) -> Result<SavedTemplate, String> {
    let _guard = LIBRARY.lock().map_err(|e| e.to_string())?;
    // An empty workspace means a mountless sandbox, isolated from the host file system. Library-owned files live in Sandy's app-data directory, so the outside-workspace checks only apply to real workspace mounts.
    let workspace = if request.workspace.trim().is_empty() {
        None
    } else {
        Some(workspace_path(&request.workspace)?)
    };
    let additional = resolve_additional_workspaces(&request.additional_workspaces)?;
    let environment = build_environment(&request, workspace.as_deref(), &additional)?;
    // Sandy writes the file the CLI will launch, so it never saves a shape sbx rejects. Hand-written extra-only files can still be linked and launched mountless; the launch guard explains that path.
    environment.ensure_additional_have_primary()?;
    let content = environment
        .to_yaml()
        .map_err(|e| format!("Cannot encode environment YAML: {e}"))?;
    Environment::check_yaml(&content).map_err(|e| format!("Template cannot be saved: {e}"))?;
    let id = unique_id();
    let mut library = records(root)?;
    let mut owned_dir: Option<PathBuf> = None;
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
        let canonical_dir = canonicalize(&directory)?;
        owned_dir = Some(canonical_dir.clone());
        canonical_dir.join("sbxenv.yaml")
    };
    let cleanup_owned = || {
        if let Some(dir) = &owned_dir {
            let _ = std::fs::remove_dir(dir);
        }
    };
    if let Err(error) = ensure_outside_all(&path, workspace.as_deref(), &additional) {
        cleanup_owned();
        return Err(error);
    }
    // Even a library-owned path isn't overwritten: each Save creates a new reusable template.
    let mut file = match std::fs::OpenOptions::new()
        .create_new(true)
        .write(true)
        .open(&path)
    {
        Ok(file) => file,
        Err(e) => {
            cleanup_owned();
            return Err(format!(
                "Cannot save {} (existing files are never overwritten): {e}",
                path.display()
            ));
        }
    };
    if let Err(error) = file
        .write_all(content.as_bytes())
        .and_then(|_| file.sync_all())
    {
        // Close the open handle before removing the file so cleanup also works on Windows.
        drop(file);
        let _ = std::fs::remove_file(&path);
        cleanup_owned();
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
    if let Err(error) = write_json(&root.join("templates.json"), &library) {
        let _ = std::fs::remove_file(&path);
        cleanup_owned();
        return Err(format!("Template library could not be saved: {error}"));
    }
    Ok(summary(Some(root), &record, &environment, content))
}

/// Link an existing local `sbxenv.yaml` file into the templates library without copying or editing the file. Relative paths inside the file stay intact and resolve against the file's directory when launched.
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
    let content = read_template_file(&canonical)?;
    let environment = Environment::from_yaml(&content)
        .map_err(|e| format!("{}: invalid environment YAML: {e}", canonical.display()))?;
    validate_local_environment(&canonical, &environment)?;
    let record = TemplateRecord {
        id: unique_id(),
        path: canonical_str,
        source: TemplateSource::LocalFile,
        agent: None,
        mixins: Vec::new(),
    };
    library.push(record.clone());
    write_json(&root.join("templates.json"), &library)
        .map_err(|error| format!("Template library could not be saved: {error}"))?;
    Ok(summary(Some(root), &record, &environment, content))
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

/// Derive a valid default template/sandbox name when a user-authored local environment file omits `name:`, matching `sbx`'s `<agent>-<directory>` rule.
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

fn summary(
    root: Option<&Path>,
    record: &TemplateRecord,
    environment: &Environment,
    content: String,
) -> SavedTemplate {
    let credentials = resolve_template_credentials(root, record, environment, &content);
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
        credentials,
        content,
    }
}

/// Reads a template file up to `MAX_ENVIRONMENT_BYTES`, rejecting oversized files via metadata before allocating and capping the stream read with `take(cap + 1)` so a file growing concurrently cannot bypass the limit.
pub(super) fn read_template_file(path: &Path) -> Result<String, String> {
    let file = std::fs::File::open(path).map_err(|e| format!("{}: {e}", path.display()))?;
    let metadata = file
        .metadata()
        .map_err(|e| format!("{}: {e}", path.display()))?;
    if metadata.len() > MAX_ENVIRONMENT_BYTES as u64 {
        return Err(format!(
            "{}: template YAML is {} bytes; the limit is {MAX_ENVIRONMENT_BYTES} bytes",
            path.display(),
            metadata.len()
        ));
    }
    let mut bytes = Vec::new();
    file.take(MAX_ENVIRONMENT_BYTES as u64 + 1)
        .read_to_end(&mut bytes)
        .map_err(|e| format!("{}: {e}", path.display()))?;
    if bytes.len() > MAX_ENVIRONMENT_BYTES {
        return Err(format!(
            "{}: template YAML exceeds the {MAX_ENVIRONMENT_BYTES}-byte limit",
            path.display()
        ));
    }
    String::from_utf8(bytes).map_err(|e| format!("{}: {e}", path.display()))
}

/// Reads the saved file and decodes it without checking it against the recorded kits: the templates list must show manually edited files instead of hiding them as warnings. Launch and editing go through read_template, which validates the decoded environment strictly.
pub(super) fn parse_template(
    root: Option<&Path>,
    record: &TemplateRecord,
) -> Result<(SavedTemplate, Environment), String> {
    let content = read_template_file(Path::new(&record.path))?;
    let environment = Environment::from_yaml(&content)
        .map_err(|e| format!("{}: invalid environment YAML: {e}", record.path))?;
    Ok((summary(root, record, &environment, content), environment))
}

pub(super) fn read_template(
    root: Option<&Path>,
    record: &TemplateRecord,
) -> Result<(SavedTemplate, Environment), String> {
    let (template, environment) = parse_template(root, record)?;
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
    if environment
        .kits
        .iter()
        .map(KitEntry::source)
        .ne(expected.iter().map(|k| k.source.as_str()))
    {
        return Err(format!(
            "{}: kit sources changed on disk; save a new template to validate their metadata and compatibility",
            record.path
        ));
    }
    for (entry, kit) in environment.kits.iter().zip(expected) {
        validate_arguments(kit, &entry.arguments())?;
    }
    Ok((template, environment))
}

pub fn list_templates(root: &Path) -> Result<Vec<SavedTemplate>, String> {
    read_library(root).map(|(templates, _)| templates)
}

/// Everything the edit wizard needs: the template's summary plus the exact kit metadata (arguments, descriptions, compatibility) recorded at save time, matched against the YAML's kit sources. Unlike the templates list, editing validates the file strictly: the wizard cannot prefill from a file whose kits no longer match the recorded metadata.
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
    let (template, environment) = read_template(Some(root), record)?;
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

/// Resolves the template file without following a final symlink. A link's name can sit outside the workspace while its target is anywhere, so an updated template is refused rather than followed or replaced. Canonicalizing the parent makes both the workspace check and the later rename use the directory that really holds the file.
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

/// Starts the temporary template owner-only, so a briefly existing empty file is never readable by other users while its recorded mode is applied.
fn create_private(options: &mut std::fs::OpenOptions) {
    #[cfg(unix)]
    {
        use std::os::unix::fs::OpenOptionsExt;
        options.mode(0o600);
    }
    #[cfg(not(unix))]
    let _ = options;
}

/// Temporary file in the template's directory that cleans itself up on drop unless explicitly committed via rename.
struct StagedTempFile {
    path: PathBuf,
    committed: bool,
}

impl StagedTempFile {
    fn stage(
        target: &Path,
        content: &str,
        permissions: std::fs::Permissions,
        expected_content: &str,
    ) -> Result<Self, String> {
        let temporary = target.with_file_name(format!(".{}.tmp", unique_id()));
        let staged = Self {
            path: temporary,
            committed: false,
        };
        let mut options = std::fs::OpenOptions::new();
        options.write(true).create_new(true);
        create_private(&mut options);
        let mut file = options
            .open(&staged.path)
            .map_err(|e| format!("Cannot update {}: {e}", target.display()))?;
        file.set_permissions(permissions)
            .map_err(|e| format!("Cannot update {}: {e}", target.display()))?;
        file.write_all(content.as_bytes())
            .and_then(|_| file.sync_all())
            .map_err(|e| format!("Cannot write {}: {e}", target.display()))?;
        drop(file);
        // Check after syncing the temporary file to minimize the window for external edits.
        if std::fs::read(target).map_err(|e| format!("Cannot update {}: {e}", target.display()))?
            != expected_content.as_bytes()
        {
            return Err("The template changed on disk. Copy your draft, then return to Templates and refresh before reapplying your edits.".into());
        }
        Ok(staged)
    }

    fn commit_with(
        mut self,
        target: &Path,
        rename: impl FnOnce(&Path, &Path) -> std::io::Result<()>,
    ) -> Result<(), String> {
        rename(&self.path, target)
            .map_err(|e| format!("Cannot update {}: {e}", target.display()))?;
        self.committed = true;
        Ok(())
    }
}

impl Drop for StagedTempFile {
    fn drop(&mut self) {
        if !self.committed {
            let _ = std::fs::remove_file(&self.path);
        }
    }
}

/// Writes through a same-directory temporary file and renames over `path`. A rename replaces the directory entry itself, so it can never truncate a target reached through a link planted after the caller's checks. The recorded mode is applied through the open handle: a path-based chmod could follow a symlink planted at the temporary name.
pub(super) fn write_template(
    path: &Path,
    content: &str,
    permissions: std::fs::Permissions,
    expected_content: &str,
) -> Result<(), String> {
    StagedTempFile::stage(path, content, permissions, expected_content)?
        .commit_with(path, |from, to| std::fs::rename(from, to))
}

/// Commits a paired template file and `templates.json` update so a failure in
/// either step leaves the file and index consistent:
/// 1. Stage the new YAML to a private temporary file and verify the target has
///    not changed on disk.
/// 2. Write the updated `templates.json` first; if that fails, the temporary
///    file is removed and neither `sbxenv.yaml` nor `templates.json` changes.
/// 3. Rename the temporary file over `target`; if that fails, roll
///    `templates.json` back to `previous_library` and remove the temporary file.
#[allow(clippy::too_many_arguments)]
pub(super) fn commit_template_and_library(
    target: &Path,
    content: &str,
    permissions: std::fs::Permissions,
    expected_content: &str,
    previous_library: &[TemplateRecord],
    updated_library: &[TemplateRecord],
    mut write_library: impl FnMut(&[TemplateRecord]) -> Result<(), String>,
    rename: impl FnOnce(&Path, &Path) -> std::io::Result<()>,
) -> Result<(), String> {
    let staged = StagedTempFile::stage(target, content, permissions, expected_content)?;
    write_library(updated_library)
        .map_err(|error| format!("Template library could not be saved: {error}"))?;
    if let Err(rename_error) = staged.commit_with(target, rename) {
        if let Err(rollback_error) = write_library(previous_library) {
            return Err(format!(
                "{rename_error} (also failed to restore template library: {rollback_error})"
            ));
        }
        return Err(rename_error);
    }
    Ok(())
}

/// Rewrites the saved file and its library record in place. The file location never moves: launches may have written snapshots next to it, and moving a custom-located file out from under the user would be surprising.
pub fn update_template(
    root: &Path,
    id: &str,
    request: UpdateTemplateRequest,
) -> Result<SavedTemplate, String> {
    let _guard = LIBRARY.lock().map_err(|e| e.to_string())?;
    let previous_library = records(root)?;
    let mut library = previous_library.clone();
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
        // Only file placement uses save_path; updating rewrites the existing file via its record instead.
        save_path: None,
    };
    let workspace = if save.workspace.trim().is_empty() {
        None
    } else {
        Some(workspace_path(&save.workspace)?)
    };
    let additional = resolve_additional_workspaces(&save.additional_workspaces)?;
    let (path, permissions) = update_path(Path::new(&record.path))?;
    // A new workspace must not swallow the existing template file, exactly like saving a template into a workspace. Check the resolved path: a symlinked parent directory can point into a workspace while the recorded path string stays outside it.
    ensure_outside_all(&path, workspace.as_deref(), &additional)?;
    // The file may have gained advanced settings since the wizard opened.
    let (previous, _) = read_template(Some(root), &record)?;
    if !previous.wizard_editable {
        return Err("This template has custom YAML settings. Edit it in Advanced.".into());
    }
    let environment = build_environment(&save, workspace.as_deref(), &additional)?;
    environment.ensure_additional_have_primary()?;
    let content = environment
        .to_yaml()
        .map_err(|e| format!("Cannot encode environment YAML: {e}"))?;
    Environment::check_yaml(&content).map_err(|e| format!("Template cannot be saved: {e}"))?;
    let updated = TemplateRecord {
        id: record.id,
        path: record.path,
        source: TemplateSource::Managed,
        agent: Some(save.agent),
        mixins: save.mixins,
    };
    library.insert(index, updated.clone());
    let index_path = root.join("templates.json");
    commit_template_and_library(
        &path,
        &content,
        permissions,
        &previous.content,
        &previous_library,
        &library,
        |entries| write_json(&index_path, &entries),
        |from, to| std::fs::rename(from, to),
    )?;
    Ok(summary(Some(root), &updated, &environment, content))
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

/// Persists direct YAML edits in place for either a managed template or a linked local environment file, refusing symlinks and writing atomically. When a managed template's `agent` or `kits` diverge from the wizard's recorded metadata, the stale wizard metadata is cleared so launching uses the edited YAML directly instead of failing with a drift error.
pub fn update_template_yaml(
    root: &Path,
    id: &str,
    content: &str,
    expected_content: &str,
) -> Result<SavedTemplate, String> {
    let _guard = LIBRARY.lock().map_err(|e| e.to_string())?;
    let mut library = records(root)?;
    let index = library
        .iter()
        .position(|record| record.id == id)
        .ok_or("Unknown saved template")?;
    let mut record = library[index].clone();
    let environment = Environment::from_yaml(content)
        .map_err(|e| format!("{}: invalid environment YAML: {e}", record.path))?;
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
    let clears_wizard_metadata = record.source == TemplateSource::Managed
        && record.agent.is_some()
        && !matches_recorded_kits(&record, &environment);
    if clears_wizard_metadata {
        let previous_library = library.clone();
        record.agent = None;
        record.mixins.clear();
        library[index] = record.clone();
        let index_path = root.join("templates.json");
        commit_template_and_library(
            &path,
            content,
            permissions,
            expected_content,
            &previous_library,
            &library,
            |entries| write_json(&index_path, &entries),
            |from, to| std::fs::rename(from, to),
        )?;
    } else {
        // Neither a linked local file nor a metadata-preserving YAML edit
        // changes templates.json, so keep the update single-file atomic.
        write_template(&path, content, permissions, expected_content)?;
    }
    Ok(summary(
        Some(root),
        &record,
        &environment,
        content.to_string(),
    ))
}

/// Removes a saved template: its file and the library record for managed templates, or only the library record for linked local environment files (leaving the user's file untouched on disk). Sandboxes created from the template keep their own copies of the environment.
pub fn delete_template(root: &Path, id: &str) -> Result<(), String> {
    let _guard = LIBRARY.lock().map_err(|e| e.to_string())?;
    let mut library = records(root)?;
    let index = library
        .iter()
        .position(|record| record.id == id)
        .ok_or("Unknown saved template")?;
    let record = library.remove(index);
    if record.source == TemplateSource::Managed {
        // The template file is deleted wherever it lives. A missing file is already gone: deleting the stale record still helps.
        match std::fs::remove_file(&record.path) {
            Ok(()) => {
                // Library-owned templates live in an empty templates/<id>/ folder; custom locations never have one, and remove_dir keeps files.
                let _ = std::fs::remove_dir(root.join("templates").join(&record.id));
            }
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => {}
            Err(e) => return Err(format!("Cannot delete {}: {e}", record.path)),
        }
    }
    write_json(&root.join("templates.json"), &library)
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
        // Only a file that cannot be read or decoded is a warning. An edited but valid environment stays listed; launch and editing surface any drift from the recorded kits when the template is actually used.
        match parse_template(Some(root), &record) {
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
    // Custom v2 agents register their descriptor name from kits, just like v3 workloads. An absent workspace creates a mountless sandbox, isolated from the host.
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
    // Agent names and kit sources can come from remote kit descriptors, and `sbx` interpolates `${{ … }}` in the values of an environment file, so those fields get the same escape as workspace paths and kit arguments. Argument names are interleaved with values in YAML and are not interpolated by sbx, so they stay raw.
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
