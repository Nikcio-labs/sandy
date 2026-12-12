//! The persisted template library: saving, listing, and validating
//! environment templates against their selected kits.

use std::collections::BTreeMap;
use std::io::Write;
use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};

use crate::catalog::KitOption;
use crate::storage::{unique_id, write_json};

use super::LIBRARY;
use super::validation::{
    builtin, canonicalize, ensure_outside, path_string, selected, upgrade_legacy_builtin,
    validate_arguments, validate_name, validate_selection, workspace_path,
};
use sandy_external::environment::{Environment, KitEntry, Workspace, escape};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SavedTemplate {
    pub id: String,
    pub name: String,
    pub path: String,
    pub agent: String,
    /// Empty for mountless templates: the sandbox has no host workspace.
    pub workspace: String,
    pub kit_version: u8,
    pub content: String,
    /// True when the file was saved at a location the user chose. Library-owned
    /// records derive their path from the id instead.
    pub custom: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SaveTemplateRequest {
    pub name: String,
    /// Empty for a mountless sandbox, isolated from the host file system.
    #[serde(default)]
    pub workspace: String,
    pub agent: KitOption,
    #[serde(default)]
    pub mixins: Vec<KitOption>,
    /// Keys are KitOption.id, never an ambiguous display name.
    #[serde(default)]
    pub arguments: BTreeMap<String, BTreeMap<String, String>>,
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
    pub agent: KitOption,
    #[serde(default)]
    pub mixins: Vec<KitOption>,
    /// Keys are KitOption.id, never an ambiguous display name.
    #[serde(default)]
    pub arguments: BTreeMap<String, BTreeMap<String, String>>,
    /// The location the user picked for a custom-location template. Library-owned
    /// records ignore it; a custom record is not rewritten unless it matches.
    #[serde(default)]
    pub confirm_path: Option<String>,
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
    pub(super) agent: KitOption,
    pub(super) mixins: Vec<KitOption>,
    /// Missing in libraries written before locations were recorded; those
    /// records are library-owned, because a recorded path must never be the
    /// authority for its own location.
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub(super) custom: bool,
}

/// Library-owned files live at `templates/<id>/sbxenv.yaml`. Ids are generated
/// by this app as lowercase hex and hyphens; anything else in a record is not
/// something the app wrote and is refused before it reaches a path join.
fn managed_directory(root: &Path, id: &str) -> Result<PathBuf, String> {
    if id.is_empty()
        || id.len() > 64
        || !id
            .bytes()
            .all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == b'-')
    {
        return Err(format!("Invalid saved template id: {id}"));
    }
    Ok(root.join("templates").join(id))
}

fn managed_path(root: &Path, id: &str) -> Result<PathBuf, String> {
    Ok(managed_directory(root, id)?.join("sbxenv.yaml"))
}

/// The only place a record becomes a filesystem location. A library-owned
/// record's `path` is legacy display data and is never used; a custom location
/// is honored only when the record explicitly says the user chose one.
pub(super) fn record_path(root: &Path, record: &TemplateRecord) -> Result<PathBuf, String> {
    if record.custom {
        let path = Path::new(&record.path);
        if !path.is_absolute() {
            return Err(format!(
                "Saved template location is not an absolute path: {}",
                record.path
            ));
        }
        Ok(path.to_path_buf())
    } else {
        managed_path(root, &record.id)
    }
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
                record.agent = upgrade_legacy_builtin(&record.agent);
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

pub fn save_template(root: &Path, request: SaveTemplateRequest) -> Result<SavedTemplate, String> {
    let _guard = LIBRARY.lock().map_err(|e| e.to_string())?;
    // An empty workspace means a mountless sandbox, isolated from the host
    // file system. Library-owned files live in Sandy's app-data directory, so
    // the outside-workspace checks only apply to a real workspace mount.
    let workspace = if request.workspace.trim().is_empty() {
        None
    } else {
        Some(workspace_path(&request.workspace)?)
    };
    let environment = build_environment(&request, workspace.as_deref())?;
    let content = environment
        .to_yaml()
        .map_err(|e| format!("Cannot encode environment YAML: {e}"))?;
    let id = unique_id();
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
        if let Some(workspace) = workspace.as_deref() {
            ensure_outside(&canonicalize(ancestor)?, workspace)?;
        }
        std::fs::create_dir_all(&directory).map_err(|e| format!("{}: {e}", directory.display()))?;
        canonicalize(directory)?.join("sbxenv.yaml")
    };
    if let Some(workspace) = workspace.as_deref() {
        ensure_outside(&path, workspace)?;
    }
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
        let _ = std::fs::remove_file(&path);
        return Err(format!("Cannot write {}: {error}", path.display()));
    }
    drop(file);
    let record = TemplateRecord {
        id: id.clone(),
        path: path_string(&path)?,
        agent: request.agent,
        mixins: request.mixins,
        custom: request.save_path.is_some(),
    };
    library.push(record.clone());
    if let Err(error) = write_json(&root.join("templates.json"), &library) {
        let _ = std::fs::remove_file(&path);
        return Err(format!("Template library could not be saved: {error}"));
    }
    Ok(summary(&record, &record.path, &environment, content))
}

fn summary(
    record: &TemplateRecord,
    path: &str,
    environment: &Environment,
    content: String,
) -> SavedTemplate {
    SavedTemplate {
        id: record.id.clone(),
        name: environment.name.clone(),
        path: path.to_string(),
        agent: environment.agent_name(),
        workspace: environment
            .workspace
            .as_ref()
            .map(Workspace::path)
            .unwrap_or_default(),
        kit_version: record.agent.schema_version,
        content,
        custom: record.custom,
    }
}

/// Reads the saved file and decodes it without checking it against the
/// recorded kits: the templates list must show manually edited files instead
/// of hiding them as warnings. Launch and editing go through read_template,
/// which validates the decoded environment strictly.
pub(super) fn parse_template(
    root: &Path,
    record: &TemplateRecord,
) -> Result<(SavedTemplate, Environment), String> {
    let path = record_path(root, record)?;
    let display = path_string(&path)?;
    let metadata =
        std::fs::symlink_metadata(&path).map_err(|e| format!("{}: {e}", path.display()))?;
    if metadata.file_type().is_symlink() {
        return Err(format!(
            "{}: the template file is a symlink; save a new template instead",
            path.display()
        ));
    }
    let content = std::fs::read_to_string(&path).map_err(|e| format!("{}: {e}", path.display()))?;
    let environment = Environment::from_yaml(&content)
        .map_err(|e| format!("{}: invalid environment YAML: {e}", path.display()))?;
    Ok((
        summary(record, &display, &environment, content),
        environment,
    ))
}

pub(super) fn read_template(
    root: &Path,
    record: &TemplateRecord,
) -> Result<(SavedTemplate, Environment), String> {
    let (template, environment) = parse_template(root, record)?;
    validate_selection(&record.agent, &record.mixins)?;
    validate_name(&environment.name)?;
    if environment.schema_version != "1" || environment.agent_name() != record.agent.name {
        return Err(format!(
            "{}: environment schema or agent changed; save a new template with the selected kits",
            template.path
        ));
    }
    let expected = selected(&record.agent, &record.mixins);
    if environment
        .kits
        .iter()
        .map(KitEntry::source)
        .ne(expected.iter().map(|k| k.source.as_str()))
    {
        return Err(format!(
            "{}: kit sources changed on disk; save a new template to validate their metadata and compatibility",
            template.path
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
    let (template, environment) = read_template(root, record)?;
    let expected = selected(&record.agent, &record.mixins);
    let mut arguments: BTreeMap<String, BTreeMap<String, String>> = BTreeMap::new();
    for (kit, entry) in expected.iter().zip(&environment.kits) {
        arguments.insert(kit.id.clone(), entry.arguments());
    }
    Ok(TemplateDetails {
        template,
        agent: record.agent.clone(),
        mixins: record.mixins.clone(),
        arguments,
    })
}

/// Resolves a template location without following a final symlink. A link's
/// name can sit outside the workspace while its target is anywhere, so an
/// updated template is refused rather than followed or replaced. Canonicalizing
/// the parent makes both the workspace check and the later rename use the
/// directory that really holds the file.
fn resolve_path(path: &Path) -> Result<PathBuf, String> {
    let parent = path
        .parent()
        .ok_or_else(|| format!("Template path has no parent directory: {}", path.display()))?;
    let parent = canonicalize(parent)
        .map_err(|e| format!("Template directory {}: {e}", parent.display()))?;
    let name = path
        .file_name()
        .ok_or_else(|| format!("Choose a template filename: {}", path.display()))?;
    Ok(parent.join(name))
}

fn update_path(path: &Path) -> Result<(PathBuf, std::fs::Permissions), String> {
    let resolved = resolve_path(path)?;
    let metadata = std::fs::symlink_metadata(&resolved)
        .map_err(|e| format!("Cannot update {}: {e}", resolved.display()))?;
    if metadata.file_type().is_symlink() {
        return Err(format!(
            "Cannot update {}: the template file is a symlink; save a new template instead",
            resolved.display()
        ));
    }
    if !metadata.is_file() {
        return Err(format!(
            "Cannot update {}: the template path is not a regular file",
            resolved.display()
        ));
    }
    Ok((resolved, metadata.permissions()))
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

/// Writes through a same-directory temporary file and renames over `path`. A
/// rename replaces the directory entry itself, so it can never truncate a
/// target reached through a link planted after the caller's checks. The
/// recorded mode is applied through the open handle: a path-based chmod could
/// follow a symlink planted at the temporary name.
pub(super) fn write_template(
    path: &Path,
    content: &str,
    permissions: std::fs::Permissions,
) -> Result<(), String> {
    let temporary = path.with_file_name(format!(".{}.tmp", unique_id()));
    let result = (|| {
        let mut options = std::fs::OpenOptions::new();
        options.write(true).create_new(true);
        create_private(&mut options);
        let mut file = options
            .open(&temporary)
            .map_err(|e| format!("Cannot update {}: {e}", path.display()))?;
        file.set_permissions(permissions)
            .map_err(|e| format!("Cannot update {}: {e}", path.display()))?;
        file.write_all(content.as_bytes())
            .and_then(|_| file.sync_all())
            .map_err(|e| format!("Cannot write {}: {e}", path.display()))?;
        drop(file);
        std::fs::rename(&temporary, path)
            .map_err(|e| format!("Cannot update {}: {e}", path.display()))
    })();
    if result.is_err() {
        let _ = std::fs::remove_file(&temporary);
    }
    result
}

/// Rewrites the saved file and its library record in place. The file location
/// never moves: launches may have written snapshots next to it, and moving a
/// custom-located file out from under the user would be surprising.
pub fn update_template(
    root: &Path,
    id: &str,
    request: UpdateTemplateRequest,
) -> Result<SavedTemplate, String> {
    let _guard = LIBRARY.lock().map_err(|e| e.to_string())?;
    let mut library = records(root)?;
    let index = library
        .iter()
        .position(|record| record.id == id)
        .ok_or("Unknown saved template")?;
    let record = library.remove(index);
    let UpdateTemplateRequest {
        name,
        workspace,
        agent,
        mixins,
        arguments,
        confirm_path,
    } = request;
    let save = SaveTemplateRequest {
        name,
        workspace,
        agent,
        mixins,
        arguments,
        // Only file placement uses save_path; updating rewrites the existing
        // file via its record instead.
        save_path: None,
    };
    let workspace = if save.workspace.trim().is_empty() {
        None
    } else {
        Some(workspace_path(&save.workspace)?)
    };
    let location = record_path(root, &record)?;
    let (path, permissions) = if record.custom {
        // The location in the library file is not a user gesture: require the
        // caller to name the file the user picked in the OS dialog.
        let confirmed = confirm_path
            .as_deref()
            .ok_or("Locate this template file to confirm its location before editing it")?;
        let (confirmed, permissions) = update_path(Path::new(confirmed))?;
        let (recorded, _) = update_path(&location)?;
        if confirmed != recorded {
            return Err(format!(
                "The located file does not match this template: {}",
                recorded.display()
            ));
        }
        (recorded, permissions)
    } else {
        update_path(&location)?
    };
    // A new workspace must not swallow the existing template file, exactly
    // like saving a template into a workspace. Check the resolved path: a
    // symlinked parent directory can point into the workspace while the
    // recorded path string stays outside it.
    if let Some(workspace) = workspace.as_deref() {
        ensure_outside(&path, workspace)?;
    }
    let environment = build_environment(&save, workspace.as_deref())?;
    let content = environment
        .to_yaml()
        .map_err(|e| format!("Cannot encode environment YAML: {e}"))?;
    write_template(&path, &content, permissions)?;
    let updated = TemplateRecord {
        id: record.id,
        path: path_string(&path)?,
        agent: save.agent,
        mixins: save.mixins,
        custom: record.custom,
    };
    library.insert(index, updated.clone());
    write_json(&root.join("templates.json"), &library)
        .map_err(|error| format!("Template library could not be saved: {error}"))?;
    Ok(summary(&updated, &updated.path, &environment, content))
}

/// Removes a saved template: its file and the library record. Sandboxes
/// created from the template keep their own copies of the environment.
pub fn delete_template(root: &Path, id: &str, confirm_path: Option<&str>) -> Result<(), String> {
    let _guard = LIBRARY.lock().map_err(|e| e.to_string())?;
    let mut library = records(root)?;
    let index = library
        .iter()
        .position(|record| record.id == id)
        .ok_or("Unknown saved template")?;
    let record = library.remove(index);
    let target = match record_path(root, &record) {
        // A record whose id or location no longer resolves has nothing safe to
        // unlink; removing the record still cleans the library.
        Err(_) => None,
        Ok(path) if record.custom => {
            let present = std::fs::symlink_metadata(&path)
                .map(|_| true)
                .or_else(|error| {
                    if error.kind() == std::io::ErrorKind::NotFound {
                        Ok(false)
                    } else {
                        Err(format!("Cannot delete {}: {error}", path.display()))
                    }
                })?;
            if present {
                let recorded = resolve_path(&path)?;
                // The location in the library file is not a user gesture:
                // require the file the user picked in the OS dialog.
                let confirmed = confirm_path.ok_or(
                    "Locate this template file to confirm its location before deleting it",
                )?;
                let confirmed = resolve_path(Path::new(confirmed))?;
                if confirmed != recorded {
                    return Err(format!(
                        "The located file does not match this template: {}",
                        recorded.display()
                    ));
                }
                Some(recorded)
            } else {
                None
            }
        }
        Ok(path) => Some(path),
    };
    if let Some(path) = &target {
        match std::fs::remove_file(path) {
            Ok(()) => {}
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => {}
            Err(e) => return Err(format!("Cannot delete {}: {e}", path.display())),
        }
    }
    // Library-owned templates live in an empty templates/<id>/ folder;
    // custom locations never have one, and remove_dir keeps files.
    if !record.custom
        && let Ok(directory) = managed_directory(root, &record.id)
    {
        let _ = std::fs::remove_dir(directory);
    }
    write_json(&root.join("templates.json"), &library)
        .map_err(|error| format!("Template library could not be saved: {error}"))
}

/// Companion to list_templates: report stale files without hiding readable ones.
pub fn template_warnings(root: &Path) -> Result<Vec<String>, String> {
    read_library(root).map(|(_, warnings)| warnings)
}

fn unconfirmed_legacy_location(root: &Path, record: &TemplateRecord) -> bool {
    if record.custom {
        return false;
    }
    let Ok(managed) = managed_path(root, &record.id) else {
        return true;
    };
    // The managed file exists (or is the recorded location): the id-derived
    // path is authoritative, whatever the legacy path field says.
    if Path::new(&record.path) == managed || managed.exists() {
        return false;
    }
    // A managed record saved before app-data canonicalization may differ only
    // by a symlinked prefix; compare the real locations when both parents
    // exist, including when the file itself was deleted.
    !real_location(Path::new(&record.path))
        .zip(real_location(&managed))
        .is_some_and(|(recorded, managed)| recorded == managed)
}

fn real_location(path: &Path) -> Option<PathBuf> {
    let parent = canonicalize(path.parent()?).ok()?;
    Some(parent.join(path.file_name()?))
}

fn read_library(root: &Path) -> Result<(Vec<SavedTemplate>, Vec<String>), String> {
    let records = {
        let _guard = LIBRARY.lock().map_err(|e| e.to_string())?;
        records(root)?
    };
    let mut templates = Vec::new();
    let mut warnings = Vec::new();
    for record in records {
        // Libraries written before locations were marked may name a custom
        // file without saying so. Its path is not trusted and the managed
        // location does not exist, so relinking is a user action.
        if unconfirmed_legacy_location(root, &record) {
            warnings.push(format!(
                "{}: this template was saved outside Sandy’s library before locations were confirmed; save a new template to manage it again",
                record.path
            ));
            continue;
        }
        // Only a file that cannot be read or decoded is a warning. An edited
        // but valid environment stays listed; launch and editing surface any
        // drift from the recorded kits when the template is actually used.
        match parse_template(root, &record) {
            Ok((template, _)) => templates.push(template),
            Err(error) => warnings.push(error),
        }
    }
    Ok((templates, warnings))
}

fn build_environment(
    request: &SaveTemplateRequest,
    workspace: Option<&Path>,
) -> Result<Environment, String> {
    validate_name(&request.name)?;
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
        Some(workspace) => Some(Workspace::Path(escape(&path_string(workspace)?))),
        None => None,
    };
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
        kits,
    })
}
