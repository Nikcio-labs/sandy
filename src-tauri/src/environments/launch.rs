//! Launching a saved template: sandbox resume, workspace overrides, source
//! authorization, and non-interactive environment creation.

use std::collections::HashSet;
use std::io::Write;
use std::path::Path;

use crate::catalog::{get_providers, github_repository, unique_id};
use crate::progress::LaunchProgress;

use super::LIBRARY;
use super::library::{read_template, records};
use super::schema::{Workspace, escape, parse_document};
use super::source_policy::allow_source_with;
use super::validation::{
    canonicalize, ensure_outside, path_string, selected, validate_name, workspace_path,
};

pub(super) trait SandboxRuntime {
    fn run(&mut self, args: &[&str]) -> Result<String, String>;
    fn exists(&mut self, name: &str) -> Result<bool, String>;
    fn start(&mut self, name: &str) -> Result<String, String>;
    /// `cwd` pins the child's working directory so path references inside the
    /// invoked command resolve relative to it (relative mixin sources).
    fn create_streaming_in(
        &mut self,
        cwd: Option<&Path>,
        args: &[&str],
        line: &mut dyn FnMut(&str),
    ) -> Result<String, String>;
    fn create_streaming(
        &mut self,
        args: &[&str],
        line: &mut dyn FnMut(&str),
    ) -> Result<String, String> {
        self.create_streaming_in(None, args, line)
    }
}

struct SbxRuntime;

impl SandboxRuntime for SbxRuntime {
    fn run(&mut self, args: &[&str]) -> Result<String, String> {
        crate::sbx::run_capture(args)
    }

    fn exists(&mut self, name: &str) -> Result<bool, String> {
        Ok(crate::sbx::list_sandboxes()?
            .iter()
            .any(|sandbox| sandbox.name == name))
    }

    fn start(&mut self, name: &str) -> Result<String, String> {
        crate::sbx::start_sandbox(name)
    }

    fn create_streaming_in(
        &mut self,
        cwd: Option<&Path>,
        args: &[&str],
        line: &mut dyn FnMut(&str),
    ) -> Result<String, String> {
        crate::sbx::run_capture_lines_in(cwd, args, line)
    }
}

pub fn launch_template(
    root: &Path,
    id: &str,
    name: Option<String>,
    workspace: Option<String>,
    progress: &mut dyn FnMut(LaunchProgress),
) -> Result<String, String> {
    launch_by_id(root, id, name, workspace, &mut SbxRuntime, progress)
}

/// Dispatches on the record's kind: imported files launch in place from
/// their own folder (see [`launch_local_with`]), saved templates go through
/// the snapshot, workspace-override, and source-authorization flow.
pub(super) fn launch_by_id(
    root: &Path,
    id: &str,
    name: Option<String>,
    workspace: Option<String>,
    runtime: &mut impl SandboxRuntime,
    progress: &mut dyn FnMut(LaunchProgress),
) -> Result<String, String> {
    let record = {
        let _guard = LIBRARY.lock().map_err(|e| e.to_string())?;
        records(root)?
            .into_iter()
            .find(|r| r.id == id)
            .ok_or_else(|| format!("Unknown saved template: {id}"))?
    };
    if record.local {
        if workspace.is_some() {
            return Err(
                "This template launches with the workspace written in its environment file".into(),
            );
        }
        return launch_local_with(&record.path, name, runtime, progress);
    }
    launch_with(root, id, name, workspace, runtime, progress)
}

pub(super) fn launch_with(
    root: &Path,
    id: &str,
    name: Option<String>,
    workspace: Option<String>,
    runtime: &mut impl SandboxRuntime,
    progress: &mut dyn FnMut(LaunchProgress),
) -> Result<String, String> {
    let (record, saved, environment) = {
        let _guard = LIBRARY.lock().map_err(|e| e.to_string())?;
        let record = records(root)?
            .into_iter()
            .find(|r| r.id == id)
            .ok_or_else(|| format!("Unknown saved template: {id}"))?;
        let (saved, environment) = read_template(&record)?;
        (record, saved, environment)
    };
    let name = name.unwrap_or_else(|| saved.name.clone());
    validate_name(&name)?;
    // Resuming an existing name preserves its recorded configuration and does
    // not replay environment creation, host hooks, or source authorization.
    if runtime
        .exists(&name)
        .map_err(|error| format!("Cannot check whether sandbox {name} already exists:\n{error}"))?
    {
        return resume_existing(&name, runtime, progress);
    }
    // An empty workspace (saved or override) launches a mountless sandbox,
    // isolated from the host file system: no directory checks apply.
    let workspace = match workspace.as_deref().unwrap_or(&saved.workspace) {
        "" => None,
        path => Some(workspace_path(path)?),
    };
    let original = canonicalize(&record.path).map_err(|e| format!("{}: {e}", record.path))?;
    if let Some(workspace) = workspace.as_deref() {
        ensure_outside(&original, workspace)?;
    }
    let providers = get_providers(root)?;
    let mut authorized = HashSet::new();
    let mut authorized_any = false;
    for kit in selected(&record.agent, &record.mixins) {
        if let Some(url) = kit.source.strip_prefix("git+https://github.com/") {
            let repository = url
                .split('#')
                .next()
                .unwrap_or_default()
                .trim_end_matches(".git");
            let provider = providers
                .iter()
                .find(|p| {
                    p.enabled
                        && p.kind == "github"
                        && github_repository(&p.repository).is_ok_and(|r| r == repository)
                })
                .ok_or_else(|| {
                    format!(
                        "Enable the GitHub provider for {repository} before launching this template"
                    )
                })?;
            if authorized.insert(repository.to_string()) {
                authorized_any = true;
                progress(LaunchProgress::Authorizing);
                allow_source_with(provider, &mut |args| runtime.run(args))?;
            }
        } else {
            return Err(format!(
                "Unsupported saved source: {}. Select a kit from an enabled GitHub provider",
                kit.source
            ));
        }
    }
    // Use an immutable per-launch snapshot, preserving the original file and the
    // sbx environment journal's file identity for later env commands.
    let directory = root.join("launches").join(unique_id());
    let mut ancestor = directory.as_path();
    while !ancestor.exists() {
        ancestor = ancestor
            .parent()
            .ok_or("Launch directory has no existing parent")?;
    }
    if let Some(workspace) = workspace.as_deref() {
        ensure_outside(&canonicalize(ancestor)?, workspace)?;
    }
    std::fs::create_dir_all(&directory).map_err(|e| e.to_string())?;
    let path = canonicalize(directory)?.join("sbxenv.yaml");
    if let Some(workspace) = workspace.as_deref() {
        ensure_outside(&path, workspace)?;
    }
    // Edit the decoded document so manually added environment settings survive.
    // Removing workspace launches a mountless sandbox with no host bind mount.
    let mut document: serde_yaml_ng::Value =
        serde_yaml_ng::from_str(&saved.content).map_err(|e| e.to_string())?;
    document["name"] = serde_yaml_ng::Value::String(name.clone());
    match (&environment.workspace, workspace) {
        (Some(Workspace::Object { path: _, clone }), Some(workspace)) => {
            document["workspace"] = serde_yaml_ng::to_value(Workspace::Object {
                path: escape(&path_string(workspace.as_path())?),
                clone: *clone,
            })
            .map_err(|e| e.to_string())?;
        }
        (Some(_), Some(workspace)) => {
            document["workspace"] =
                serde_yaml_ng::Value::String(escape(&path_string(workspace.as_path())?));
        }
        (Some(_), None) => {
            document
                .as_mapping_mut()
                .ok_or("Environment file is not a mapping")?
                .remove("workspace");
        }
        // A mountless template cannot gain a workspace without re-saving:
        // mountless is the recorded isolation choice for this launch.
        (None, _) => {}
    }
    let content = serde_yaml_ng::to_string(&document).map_err(|e| e.to_string())?;
    let mut file = std::fs::OpenOptions::new()
        .create_new(true)
        .write(true)
        .open(&path)
        .map_err(|e| e.to_string())?;
    file.write_all(content.as_bytes())
        .and_then(|_| file.sync_all())
        .map_err(|e| e.to_string())?;
    let path = path_string(&path)?;
    progress(if authorized_any {
        LaunchProgress::Creating
    } else {
        LaunchProgress::Preparing
    });
    let created = runtime
        .create_streaming(&["env", "create", "--force", "--name", &name, &path], &mut |text| {
            progress(LaunchProgress::Output {
                line: text.to_string(),
            });
        })
        .map_err(|e| format!("Environment creation failed. Launch file retained at {path} for diagnostics and retry:\n{e}"))?;
    progress(LaunchProgress::Starting);
    let started = runtime.start(&name).map_err(|error| {
        format!("Environment {name} was created, but it could not be started. Retry with sbx run --detach --name {name}; launching this name again will resume it without recreating it.\nLaunch file: {path}\nCreate output: {created}\n{error}")
    })?;
    progress(LaunchProgress::Ready);
    Ok(format!(
        "Created and started sandbox {name} in the background without attaching an interactive session.\nLaunch file: {path}\n{created}\n{started}"
    ))
}

/// An existing sandbox with the target name keeps its recorded configuration:
/// starting it resumes the sandbox instead of applying the environment file.
fn resume_existing(
    name: &str,
    runtime: &mut impl SandboxRuntime,
    progress: &mut dyn FnMut(LaunchProgress),
) -> Result<String, String> {
    progress(LaunchProgress::Starting);
    let output = runtime.start(name).map_err(|error| {
        format!("Existing sandbox {name} could not be started. Retry with sbx run --detach --name {name}:\n{error}")
    })?;
    Ok(format!(
        "Started existing sandbox {name} in the background using its existing agent, kits, and workspace.\n{output}"
    ))
}

/// Launches an environment file directly from disk. The file runs in place —
/// `sbx` resolves relative mixin references against the file's own folder —
/// so no name or workspace edits are written back and no per-launch snapshot
/// is made.
pub(super) fn launch_local_with(
    file: &str,
    name: Option<String>,
    runtime: &mut impl SandboxRuntime,
    progress: &mut dyn FnMut(LaunchProgress),
) -> Result<String, String> {
    let path = canonicalize(file).map_err(|e| format!("{file}: {e}"))?;
    let content = std::fs::read_to_string(&path).map_err(|e| format!("{}: {e}", path.display()))?;
    let environment = parse_document(&content, &path)?;
    let name = name.unwrap_or(environment.name);
    validate_name(&name)?;
    if runtime
        .exists(&name)
        .map_err(|error| format!("Cannot check whether sandbox {name} already exists:\n{error}"))?
    {
        return resume_existing(&name, runtime, progress);
    }
    let path = path_string(&path)?;
    let directory = Path::new(&path)
        .parent()
        .ok_or("Template file has no parent directory")?;
    // The CLI enforces its own kit source policy: a hand-written file carries
    // no provider metadata, so no GitHub source is pre-authorized here. No
    // workspace containment check either: Sandy writes nothing, the file is
    // user-owned and launched in place, exactly like running sbx by hand.
    progress(LaunchProgress::Preparing);
    let created = runtime
        .create_streaming_in(
            Some(directory),
            &["env", "create", "--force", "--name", &name, &path],
            &mut |text| {
                progress(LaunchProgress::Output {
                    line: text.to_string(),
                });
            },
        )
        .map_err(|e| format!("Environment creation failed:\n{e}"))?;
    progress(LaunchProgress::Starting);
    let started = runtime.start(&name).map_err(|error| {
        format!("Environment {name} was created, but it could not be started. Retry with sbx run --detach --name {name}; launching this name again will resume it without recreating it.\nCreate output: {created}\n{error}")
    })?;
    progress(LaunchProgress::Ready);
    Ok(format!(
        "Created and started sandbox {name} in the background without attaching an interactive session.\n{created}\n{started}"
    ))
}
