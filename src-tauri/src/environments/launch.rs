//! Launching a saved template: sandbox resume, workspace overrides, source
//! authorization, and non-interactive environment creation.

use std::collections::HashSet;
use std::io::Write;
use std::path::Path;

use crate::progress::LaunchProgress;
use crate::storage::unique_id;

use super::LIBRARY;
use super::library::{read_template, records};
use super::source_policy::ensure_source_trusted_with;
use super::validation::{
    canonicalize, ensure_outside, path_string, selected, validate_name, workspace_path,
};
use sandy_external::environment::rewrite_yaml;
use sandy_external::github::source_repository;
use sandy_external::sbx::commands;

pub fn launch_template(
    root: &Path,
    id: &str,
    name: Option<String>,
    workspace: Option<String>,
    progress: &mut dyn FnMut(LaunchProgress),
) -> Result<String, String> {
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
        crate::sbx::run_capture(args)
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
        progress(LaunchProgress::Starting);
        let output = runtime
            .start(&name, &mut |text| {
                progress(LaunchProgress::Output {
                    line: text.to_string(),
                });
            })
            .map_err(|error| {
                format!("Existing sandbox {name} could not be started. Retry with sbx run --detach --name {name}:\n{error}")
            })?;
        progress(LaunchProgress::Ready);
        return Ok(format!(
            "Started existing sandbox {name} in the background using its existing agent, kits, and workspace.\n{output}"
        ));
    }
    // An explicit empty workspace override asks for a mountless launch and
    // drops every host mount, including the template's additional workspaces.
    // Omitting the override keeps the template's mounts, which may be
    // additional workspaces without a primary one.
    let workspace_override = workspace.as_deref();
    let drop_additional_workspaces = workspace_override == Some("");
    let workspace = match workspace_override {
        Some("") => None,
        Some(path) => Some(workspace_path(path)?),
        None if saved.workspace.is_empty() => None,
        None => Some(workspace_path(&saved.workspace)?),
    };
    let original = canonicalize(&record.path).map_err(|e| format!("{}: {e}", record.path))?;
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
    }
    for dir in &mounted_dirs {
        ensure_outside(&original, dir)?;
    }
    let mut checked = HashSet::new();
    let mut checked_any = false;
    for kit in selected(&record.agent, &record.mixins) {
        if let Some(repository) = source_repository(&kit.source) {
            if checked.insert(repository.to_string()) {
                checked_any = true;
                progress(LaunchProgress::Authorizing);
                ensure_source_trusted_with(repository, &mut |args| runtime.run(args))?;
            }
        } else {
            return Err(format!(
                "Unsupported saved source: {}. Select a kit from a trusted GitHub provider or a built-in agent",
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
    for dir in &mounted_dirs {
        ensure_outside(&canonicalize(ancestor)?, dir)?;
    }
    std::fs::create_dir_all(&directory).map_err(|e| e.to_string())?;
    let path = canonicalize(directory)?.join("sbxenv.yaml");
    for dir in &mounted_dirs {
        ensure_outside(&path, dir)?;
    }
    // A launch override cannot add a host mount to a mountless template.
    let mount = environment
        .workspace
        .and(workspace.as_deref())
        .map(path_string)
        .transpose()?;
    let content = rewrite_yaml(
        &saved.content,
        &name,
        mount.as_deref(),
        drop_additional_workspaces,
    )?;
    let mut file = std::fs::OpenOptions::new()
        .create_new(true)
        .write(true)
        .open(&path)
        .map_err(|e| e.to_string())?;
    file.write_all(content.as_bytes())
        .and_then(|_| file.sync_all())
        .map_err(|e| e.to_string())?;
    let path = path_string(&path)?;
    progress(if checked_any {
        LaunchProgress::Creating
    } else {
        LaunchProgress::Preparing
    });
    let created = runtime
        .create_streaming(&commands::create_environment(&name, &path).arg_refs(), &mut |text| {
            progress(LaunchProgress::Output {
                line: text.to_string(),
            });
        })
        .map_err(|e| {
            let mut message = format!(
                "Environment creation failed. Launch file retained at {path} for diagnostics and retry:\n{e}"
            );
            if !saved.mcp_servers.is_empty() {
                // The hook runs after the sandbox exists, so a failure can
                // leave a resumable sandbox behind that skips the hook.
                message.push_str(&format!(
                    "\nThis template loads MCP servers after creation. If that step failed, make sure each server is registered and authorized on the host (`sbx mcp ls`; `sbx mcp auth <server>` for one that needs it), then retry. If sandbox {name} already exists, launching this name resumes it without rerunning the step: load missing servers with `sbx mcp load <server> --sandbox {name}`, or remove the sandbox and launch again to recreate it."
                ));
            }
            message
        })?;
    progress(LaunchProgress::Starting);
    let started = runtime
        .start(&name, &mut |text| {
            progress(LaunchProgress::Output {
                line: text.to_string(),
            });
        })
        .map_err(|error| {
            format!("Environment {name} was created, but it could not be started. Retry with sbx run --detach --name {name}; launching this name again will resume it without recreating it.\nLaunch file: {path}\nCreate output: {created}\n{error}")
        })?;
    progress(LaunchProgress::Ready);
    Ok(format!(
        "Created and started sandbox {name} in the background without attaching an interactive session.\nLaunch file: {path}\n{created}\n{started}"
    ))
}
