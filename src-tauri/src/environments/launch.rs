//! Launching a saved template: sandbox resume, workspace overrides, source authorization, and non-interactive environment creation.

use std::collections::HashSet;
use std::io::Write;
use std::path::Path;

use crate::progress::LaunchProgress;
use crate::storage::unique_id;

use super::LIBRARY;
use super::library::{TemplateSource, read_template, records};
use super::source_policy::ensure_source_trusted_with;
use super::validation::{
    canonicalize, ensure_outside, path_string, selected, validate_name, workspace_path,
};
use sandy_external::environment::{
    Environment, Workspace, is_relative_local_path, resolve_snapshot_paths,
    rewrite_local_mountless_yaml, rewrite_yaml, workspace_override_yaml,
};
use sandy_external::github::source_repository;
use sandy_external::sbx::commands;

/// Structured result of launching a saved template. The backend is the source of truth for whether the CLI created a new sandbox or resumed an existing one, so the UI never has to guess from a stale pre-launch check.
#[derive(Debug, Clone, PartialEq, Eq, serde::Serialize)]
pub struct LaunchOutcome {
    pub resumed: bool,
    pub summary: String,
}

pub fn launch_template(
    root: &Path,
    id: &str,
    name: Option<String>,
    workspace: Option<String>,
    progress: &mut dyn FnMut(LaunchProgress),
) -> Result<LaunchOutcome, String> {
    launch_with(root, id, name, workspace, &mut SbxRuntime, progress)
}

pub(super) trait SandboxRuntime {
    fn run(&mut self, args: &[&str]) -> Result<String, String>;
    fn exists(&mut self, name: &str) -> Result<bool, String>;
    fn start(&mut self, name: &str, line: &mut dyn FnMut(&str)) -> Result<String, String>;
    fn create_streaming(
        &mut self,
        args: &[&str],
        line: &mut dyn FnMut(&str),
    ) -> Result<String, String>;
}

struct SbxRuntime;

impl SandboxRuntime for SbxRuntime {
    fn run(&mut self, args: &[&str]) -> Result<String, String> {
        crate::sbx::run_capture_read(args)
    }

    fn exists(&mut self, name: &str) -> Result<bool, String> {
        Ok(crate::sbx::list_sandboxes()?
            .iter()
            .any(|sandbox| sandbox.name == name))
    }

    fn start(&mut self, name: &str, line: &mut dyn FnMut(&str)) -> Result<String, String> {
        crate::sbx::start_sandbox_streaming(name, line)
    }

    fn create_streaming(
        &mut self,
        args: &[&str],
        line: &mut dyn FnMut(&str),
    ) -> Result<String, String> {
        crate::sbx::run_capture_lines(args, line)
    }
}

pub(super) fn launch_with(
    root: &Path,
    id: &str,
    name: Option<String>,
    workspace: Option<String>,
    runtime: &mut impl SandboxRuntime,
    progress: &mut dyn FnMut(LaunchProgress),
) -> Result<LaunchOutcome, String> {
    let (record, saved, environment) = {
        let _guard = LIBRARY.lock().map_err(|e| e.to_string())?;
        let record = records(root)?
            .into_iter()
            .find(|r| r.id == id)
            .ok_or_else(|| format!("Unknown saved template: {id}"))?;
        let (saved, environment) = read_template(Some(root), &record)?;
        (record, saved, environment)
    };
    let name = name.unwrap_or_else(|| saved.name.clone());
    validate_name(&name)?;
    // Resuming an existing name preserves its recorded configuration and does not replay environment creation, host hooks, or source authorization.
    if runtime
        .exists(&name)
        .map_err(|error| format!("Cannot check whether sandbox {name} already exists:\n{error}"))?
    {
        progress(LaunchProgress::Starting);
        let _output = runtime
            .start(&name, &mut |text| {
                progress(LaunchProgress::Output {
                    line: text.to_string(),
                });
            })
            .map_err(|error| {
                format!("Existing sandbox {name} could not be started. Retry with sbx run --detach --name {name}:\n{error}")
            })?;
        progress(LaunchProgress::Ready);
        return Ok(LaunchOutcome {
            resumed: true,
            summary: format!(
                "Started existing sandbox {name} in the background using its existing agent, kits, and workspace."
            ),
        });
    }
    // The snapshot resolves relative paths against the template directory, so judge the saved value before resolution so whitespace still counts as no primary.
    let saved_primary = environment
        .workspace
        .as_ref()
        .map(Workspace::path)
        .filter(|path| !path.trim().is_empty());
    let workspace_override = workspace.as_deref();
    // A workspace override can only redirect a saved primary workspace, so refuse it when there is none instead of silently dropping the folder; extra-only templates already fail their additional-workspace check with the requirement they are missing.
    if saved_primary.is_none()
        && environment.additional_workspaces.is_empty()
        && let Some(path) = workspace_override
        && !path.is_empty()
    {
        return Err(format!(
            "Template {} has no primary workspace, so it cannot mount {path}. Launch it without a workspace override, or edit the template to add a workspace folder.",
            saved.name
        ));
    }
    if record.source == TemplateSource::LocalFile {
        return launch_local_file(
            root,
            &record.path,
            &saved,
            &environment,
            &name,
            workspace_override,
            runtime,
            progress,
        );
    }

    let original = canonicalize(&record.path).map_err(|e| format!("{}: {e}", record.path))?;
    let original_dir = original
        .parent()
        .ok_or("Template has no parent directory")?;
    let resolved = resolve_snapshot_paths(&saved.content, original_dir)?;
    let environment = Environment::from_yaml(&resolved).map_err(|e| e.to_string())?;
    // An explicit empty workspace override asks for a mountless launch and drops every host mount, including the template's additional workspaces. Omitting the override keeps the template's mounts, but sbx only accepts additionalWorkspaces next to a real primary workspace. A launch override cannot add a primary to a template that was saved without one.
    let drop_additional_workspaces = workspace_override == Some("");
    let resolved_primary = environment.workspace.as_ref().map(Workspace::path);
    if !drop_additional_workspaces {
        let effective = match workspace_override {
            Some(path) => Some(path).filter(|path| !path.trim().is_empty()),
            None => resolved_primary
                .as_deref()
                .filter(|path| !path.trim().is_empty()),
        };
        environment.ensure_additional_have_primary_with(if saved_primary.is_some() {
            effective
        } else {
            None
        })?;
    }
    let workspace = match workspace_override {
        Some("") => None,
        Some(path) => Some(workspace_path(path)?),
        None => resolved_primary
            .as_deref()
            .filter(|path| !path.trim().is_empty())
            .map(workspace_path)
            .transpose()?,
    };
    let mount = saved_primary
        .as_ref()
        .and(workspace.as_deref())
        .map(path_string)
        .transpose()?;
    let mut mounted_dirs = Vec::new();
    if let Some(workspace) = workspace.as_deref() {
        mounted_dirs.push(workspace.to_path_buf());
    }
    if !drop_additional_workspaces {
        for extra in &environment.additional_workspaces {
            let host = extra.host_path();
            if Path::new(&host).is_absolute() {
                mounted_dirs.push(workspace_path(&host)?);
            }
        }
        for path in environment.mount_paths() {
            if Path::new(&path).is_absolute() {
                mounted_dirs.push(workspace_path(&path)?);
            }
        }
    }
    for dir in &mounted_dirs {
        ensure_outside(&original, dir)?;
    }
    let mut checked = HashSet::new();
    let mut checked_any = false;
    if let Some(agent) = record.agent.as_ref() {
        for kit in selected(agent, &record.mixins) {
            if let Some(repository) = source_repository(&kit.source) {
                if checked.insert(repository.to_string()) {
                    checked_any = true;
                    progress(LaunchProgress::Authorizing);
                    ensure_source_trusted_with(repository, &mut |args| runtime.run(args))?;
                }
            } else if Path::new(&kit.source).is_absolute() {
                validate_local_kit_path(Path::new(&kit.source))?;
            } else {
                return Err(format!(
                    "Unsupported saved source: {}. Select a kit from a trusted GitHub provider, a local kit folder, or a built-in agent",
                    kit.source
                ));
            }
        }
    } else {
        for entry in &environment.kits {
            let source = entry.source();
            if let Some(repository) = source_repository(&source) {
                if checked.insert(repository.to_string()) {
                    checked_any = true;
                    progress(LaunchProgress::Authorizing);
                    ensure_source_trusted_with(repository, &mut |args| runtime.run(args))?;
                }
            } else if Path::new(&source).is_absolute() {
                validate_local_kit_path(Path::new(&source))?;
            }
        }
    }
    // Use an immutable per-launch snapshot, preserving the original file and the sbx environment journal's file identity for later env commands.
    let path = prepare_launch_file(root, "sbxenv.yaml", &mounted_dirs)?;
    let content = rewrite_yaml(
        &resolved,
        &name,
        mount.as_deref(),
        drop_additional_workspaces,
    )?;
    write_new_file(&path, &content)?;
    let path = path_string(&path)?;
    run_create_and_start(
        &name,
        &[path.as_str()],
        &path,
        checked_any,
        !saved.mcp_servers.is_empty(),
        runtime,
        progress,
    )
}

#[allow(clippy::too_many_arguments)]
fn launch_local_file(
    root: &Path,
    record_path: &str,
    saved: &super::library::SavedTemplate,
    environment: &sandy_external::environment::Environment,
    name: &str,
    workspace_override: Option<&str>,
    runtime: &mut impl SandboxRuntime,
    progress: &mut dyn FnMut(LaunchProgress),
) -> Result<LaunchOutcome, String> {
    // The file is passed to sbx unchanged unless this is a mountless launch, so an extra-only linked file would fail inside the CLI. An override cannot repair that: without a primary there is nothing to be additional to. Fail before authorizing sources or spawning anything.
    if workspace_override != Some("") {
        environment.ensure_additional_have_primary()?;
    }
    let original = canonicalize(record_path).map_err(|e| format!("{record_path}: {e}"))?;
    let original_dir = original.parent().ok_or_else(|| {
        format!(
            "Environment file {} has no parent directory",
            original.display()
        )
    })?;
    let original_str = path_string(&original)?;

    let mut checked = HashSet::new();
    let mut checked_any = false;
    for entry in &environment.kits {
        let source = entry.source();
        if let Some(repository) = source_repository(&source) {
            if checked.insert(repository.to_string()) {
                checked_any = true;
                progress(LaunchProgress::Authorizing);
                ensure_source_trusted_with(repository, &mut |args| runtime.run(args))?;
            }
        } else if is_relative_local_path(&source) {
            validate_local_kit_path(&original_dir.join(&source))?;
        } else if Path::new(&source).is_absolute() {
            validate_local_kit_path(Path::new(&source))?;
        }
    }

    let has_mounts = environment.workspace.is_some()
        || !environment.additional_workspaces.is_empty()
        || !environment.mounts.is_empty();
    let (launch_files, reported_path): (Vec<String>, String) =
        if workspace_override == Some("") && has_mounts {
            let snapshot_path = prepare_launch_file(root, "sbxenv.yaml", &[])?;
            let content = rewrite_local_mountless_yaml(&saved.content, name, original_dir)?;
            write_new_file(&snapshot_path, &content)?;
            let snapshot_str = path_string(&snapshot_path)?;
            (vec![snapshot_str.clone()], snapshot_str)
        } else if let Some(path) = workspace_override
            && !path.is_empty()
            && environment.workspace.is_some()
            && path != saved.workspace
        {
            let resolved_override = resolve_local_workspace(original_dir, path)?;
            let same_as_original = !saved.workspace.contains("${{")
                && resolve_local_workspace(original_dir, &saved.workspace)
                    .is_ok_and(|existing| existing == resolved_override);
            if same_as_original {
                (vec![original_str.clone()], original_str)
            } else {
                let mut mounted_dirs = vec![resolved_override.clone()];
                for extra in &environment.additional_workspaces {
                    let host = extra.host_path();
                    if !host.contains("${{")
                        && let Ok(dir) = resolve_local_workspace(original_dir, &host)
                    {
                        mounted_dirs.push(dir);
                    }
                }
                let override_path = prepare_launch_file(root, "override.yaml", &mounted_dirs)?;
                let resolved_str = path_string(&resolved_override)?;
                let overlay = workspace_override_yaml(&saved.content, &resolved_str)?;
                write_new_file(&override_path, &overlay)?;
                let override_str = path_string(&override_path)?;
                (
                    vec![original_str.clone(), override_str.clone()],
                    format!("{original_str} (with workspace override {override_str})"),
                )
            }
        } else {
            (vec![original_str.clone()], original_str)
        };

    let path_refs: Vec<&str> = launch_files.iter().map(String::as_str).collect();
    run_create_and_start(
        name,
        &path_refs,
        &reported_path,
        checked_any,
        !saved.mcp_servers.is_empty(),
        runtime,
        progress,
    )
}

fn validate_local_kit_path(path: &Path) -> Result<(), String> {
    let canonical = canonicalize(path)
        .map_err(|e| format!("Local kit {} could not be found: {e}", path.display()))?;
    let is_zip = canonical.is_file()
        && canonical
            .extension()
            .and_then(|ext| ext.to_str())
            .is_some_and(|ext| ext.eq_ignore_ascii_case("zip"));
    if !canonical.is_dir() && !is_zip {
        return Err(format!(
            "Local kit {} must be a directory or a .zip archive",
            canonical.display()
        ));
    }
    Ok(())
}

fn resolve_local_workspace(base_dir: &Path, path: &str) -> Result<std::path::PathBuf, String> {
    if Path::new(path).is_absolute() {
        workspace_path(path)
    } else {
        let joined = base_dir.join(path);
        let canonical = canonicalize(&joined).map_err(|e| {
            format!(
                "Workspace {path} (resolved from {}): {e}",
                base_dir.display()
            )
        })?;
        if !canonical.is_dir() {
            return Err(format!("Workspace {path} is not a directory"));
        }
        Ok(canonical)
    }
}

fn prepare_launch_file(
    root: &Path,
    filename: &str,
    mounted_dirs: &[std::path::PathBuf],
) -> Result<std::path::PathBuf, String> {
    let directory = root.join("launches").join(unique_id());
    let mut ancestor = directory.as_path();
    while !ancestor.exists() {
        ancestor = ancestor
            .parent()
            .ok_or("Launch directory has no existing parent")?;
    }
    for dir in mounted_dirs {
        ensure_outside(&canonicalize(ancestor)?, dir)?;
    }
    std::fs::create_dir_all(&directory).map_err(|e| e.to_string())?;
    let path = canonicalize(directory)?.join(filename);
    for dir in mounted_dirs {
        ensure_outside(&path, dir)?;
    }
    Ok(path)
}

fn write_new_file(path: &Path, content: &str) -> Result<(), String> {
    let mut file = std::fs::OpenOptions::new()
        .create_new(true)
        .write(true)
        .open(path)
        .map_err(|e| e.to_string())?;
    file.write_all(content.as_bytes())
        .and_then(|_| file.sync_all())
        .map_err(|e| e.to_string())
}

fn run_create_and_start(
    name: &str,
    files: &[&str],
    reported_path: &str,
    checked_any: bool,
    has_mcp_servers: bool,
    runtime: &mut impl SandboxRuntime,
    progress: &mut dyn FnMut(LaunchProgress),
) -> Result<LaunchOutcome, String> {
    progress(if checked_any {
        LaunchProgress::Creating
    } else {
        LaunchProgress::Preparing
    });
    let created = runtime
        .create_streaming(
            &commands::create_environment_files(name, files).arg_refs(),
            &mut |text| {
                progress(LaunchProgress::Output {
                    line: text.to_string(),
                });
            },
        )
        .map_err(|e| {
            let mut message = format!(
                "Environment creation failed. Launch file retained at {reported_path} for diagnostics and retry:\n{e}"
            );
            if has_mcp_servers {
                // The hook runs after the sandbox exists, so a failure can leave a resumable sandbox behind that skips the hook.
                message.push_str(&format!(
                    "\nThis template loads MCP servers after creation. If that step failed, make sure each server is registered and authorized on the host (`sbx mcp ls`; `sbx mcp auth <server>` for one that needs it), then retry. If sandbox {name} already exists, launching this name resumes it without rerunning the step: load missing servers with `sbx mcp load <server> --sandbox {name}`, or remove the sandbox and launch again to recreate it."
                ));
            }
            message
        })?;
    progress(LaunchProgress::Starting);
    let _started = runtime
        .start(name, &mut |text| {
            progress(LaunchProgress::Output {
                line: text.to_string(),
            });
        })
        .map_err(|error| {
            format!("Environment {name} was created, but it could not be started. Retry with sbx run --detach --name {name}; launching this name again will resume it without recreating it.\nLaunch file: {reported_path}\nCreate output: {created}\n{error}")
        })?;
    progress(LaunchProgress::Ready);
    Ok(LaunchOutcome {
        resumed: false,
        summary: format!(
            "Created and started sandbox {name} in the background from {reported_path}."
        ),
    })
}
