//! Local folder kit discovery: scans a single kit/mixin folder or a parent folder containing multiple kits/mixins using the same descriptor validation rules as GitHub discovery.

use std::path::{Path, PathBuf};

use sandy_external::kit::{Descriptor, comment_descriptor};

use super::ProviderKits;
use super::descriptor::{option_from_descriptor, schema_version};
use super::store::local_folder;
use super::types::{Catalog, KitOption, Provider};

const MAX_DEPTH: usize = 8;
const MAX_VISITED_ENTRIES: usize = 5_000;
const MAX_CANDIDATES: usize = 512;
const MAX_READ_BYTES: u64 = 512 * 1024;
const SKIPPED_DIRS: &[&str] = &[".git", ".hg", ".svn", "node_modules", "target"];

pub(super) fn discover_local(provider: &Provider) -> Result<Catalog, String> {
    let configured = local_folder(&provider.repository)?;
    let root = crate::paths::canonicalize(&configured)
        .map_err(|e| format!("Local kit folder {configured}: {e}"))?;
    if !root.is_dir() {
        return Err(format!("Local kit folder {configured} is not a directory"));
    }

    let mut collector = ProviderKits::new(&provider.label);
    let mut scan_warnings = Vec::new();
    let mut candidates = Vec::new();
    let mut visited = 0usize;
    let mut truncated = false;
    collect_candidates(
        &root,
        &root,
        0,
        &mut visited,
        &mut truncated,
        &mut candidates,
        &mut scan_warnings,
        &provider.label,
    );
    for warning in scan_warnings {
        collector.push_warning(warning);
    }

    if truncated {
        collector.push_warning(format!(
            "{}: folder scan reached the {MAX_VISITED_ENTRIES}-entry limit; choose a more focused kit folder for complete discovery",
            provider.label
        ));
    }

    candidates.sort_by_key(|(relative, _)| (!is_spec_yaml(relative), relative.clone()));
    if candidates.len() > MAX_CANDIDATES {
        collector.push_warning(format!(
            "{}: folder contains {} possible descriptors; only the first {MAX_CANDIDATES} are read (spec.yaml first). Use a focused kit folder for complete discovery",
            provider.label,
            candidates.len()
        ));
        candidates.truncate(MAX_CANDIDATES);
    }

    let total_candidates = candidates.len();
    let mut processed = 0usize;
    for (relative, full_path) in candidates {
        processed += 1;
        let metadata = match std::fs::symlink_metadata(&full_path) {
            Ok(metadata) => metadata,
            Err(error) => {
                collector.push_warning(format!("{} / {relative}: {error}", provider.label));
                continue;
            }
        };
        if metadata.file_type().is_symlink() || !metadata.is_file() {
            continue;
        }
        if metadata.len() > MAX_READ_BYTES {
            if is_spec_yaml(&relative) {
                collector.push_warning(format!(
                    "{} / {relative}: kit descriptor is {} bytes; the limit is {MAX_READ_BYTES} bytes",
                    provider.label,
                    metadata.len()
                ));
            }
            continue;
        }
        let text = match std::fs::read_to_string(&full_path) {
            Ok(text) => text,
            Err(error) => {
                collector.push_warning(format!("{} / {relative}: {error}", provider.label));
                continue;
            }
        };
        let text = comment_descriptor(&text).unwrap_or(text);
        let descriptor = match Descriptor::parse(&text) {
            Ok(descriptor) => descriptor,
            Err(error) => {
                if text.contains("schemaVersion:") && text.contains("kind:") {
                    collector.push_warning(format!("{} / {relative}: {error}", provider.label));
                }
                continue;
            }
        };
        if !matches!(schema_version(&descriptor), Some(2 | 3)) || descriptor.kind.is_none() {
            continue;
        }
        if schema_version(&descriptor) == Some(2) && !is_spec_yaml(&relative) {
            continue;
        }
        let Some(directory) = full_path.parent() else {
            continue;
        };
        let Some(source) = directory.to_str() else {
            collector.push_warning(format!(
                "{} / {relative}: kit directory path is not valid Unicode",
                provider.label
            ));
            continue;
        };
        let fallback = directory
            .file_name()
            .and_then(|name| name.to_str())
            .filter(|name| !name.is_empty())
            .unwrap_or(&provider.label);
        match option_from_descriptor(&descriptor, source, &provider.id, fallback, None) {
            Ok(kit) => {
                if !collector.admit(source.to_string(), &relative, kit) {
                    break;
                }
            }
            Err(error) => {
                collector.push_warning(format!("{} / {relative}: {error}", provider.label))
            }
        }
    }

    let skipped = total_candidates.saturating_sub(processed);
    let mut catalog = collector.finish(skipped);
    if catalog.kits.is_empty() && catalog.warnings.is_empty() {
        catalog.warnings.push(format!(
            "{}: no v2 or v3 kit descriptors were found in {}",
            provider.label,
            root.display()
        ));
    }

    Ok(catalog)
}

#[allow(clippy::too_many_arguments)]
fn collect_candidates(
    root: &Path,
    dir: &Path,
    depth: usize,
    visited: &mut usize,
    truncated: &mut bool,
    candidates: &mut Vec<(String, PathBuf)>,
    warnings: &mut Vec<String>,
    label: &str,
) {
    if depth > MAX_DEPTH || *truncated {
        return;
    }
    let entries = match std::fs::read_dir(dir) {
        Ok(entries) => entries,
        Err(error) => {
            warnings.push(format!("{label} / {}: {error}", dir.display()));
            return;
        }
    };
    let mut children = Vec::new();
    for entry in entries {
        match entry {
            Ok(entry) => children.push(entry),
            Err(error) => warnings.push(format!("{label} / {}: {error}", dir.display())),
        }
    }
    children.sort_by_key(|entry| entry.file_name());
    for entry in children {
        if *visited >= MAX_VISITED_ENTRIES {
            *truncated = true;
            return;
        }
        *visited += 1;
        let file_type = match entry.file_type() {
            Ok(file_type) => file_type,
            Err(error) => {
                warnings.push(format!("{label} / {}: {error}", entry.path().display()));
                continue;
            }
        };
        if file_type.is_symlink() {
            continue;
        }
        let path = entry.path();
        if file_type.is_dir() {
            if entry
                .file_name()
                .to_str()
                .is_some_and(|name| SKIPPED_DIRS.contains(&name))
            {
                continue;
            }
            collect_candidates(
                root,
                &path,
                depth + 1,
                visited,
                truncated,
                candidates,
                warnings,
                label,
            );
        } else if file_type.is_file() && is_candidate_file(&path) {
            let relative = path
                .strip_prefix(root)
                .unwrap_or(&path)
                .to_string_lossy()
                .replace('\\', "/");
            candidates.push((relative, path));
        }
    }
}

/// Parse a single local kit directory (non-recursive) into a `KitOption` for credential inspection on linked local templates and custom YAML files.
pub(crate) fn inspect_local_kit_dir(dir: &Path) -> Option<KitOption> {
    let canonical = crate::paths::canonicalize(dir).ok()?;
    if !canonical.is_dir() {
        return None;
    }
    let source = canonical.to_str()?;
    let entries = std::fs::read_dir(&canonical).ok()?;
    let mut files: Vec<PathBuf> = entries
        .filter_map(Result::ok)
        .filter(|entry| {
            entry
                .file_type()
                .is_ok_and(|ft| ft.is_file() && !ft.is_symlink())
        })
        .map(|entry| entry.path())
        .filter(|path| is_candidate_file(path))
        .collect();
    files.sort_by_key(|path| {
        let name = path.file_name().and_then(|n| n.to_str()).unwrap_or("");
        (name != "spec.yaml", name.to_string())
    });
    let fallback = canonical
        .file_name()
        .and_then(|name| name.to_str())
        .filter(|name| !name.is_empty())
        .unwrap_or("local-kit");
    let mut found = None;
    for path in files {
        let Ok(metadata) = std::fs::symlink_metadata(&path) else {
            continue;
        };
        if metadata.len() > MAX_READ_BYTES {
            continue;
        }
        let Ok(text) = std::fs::read_to_string(&path) else {
            continue;
        };
        let text = comment_descriptor(&text).unwrap_or(text);
        let Ok(descriptor) = Descriptor::parse(&text) else {
            continue;
        };
        let Some(version) = schema_version(&descriptor) else {
            continue;
        };
        if !matches!(version, 2 | 3) || descriptor.kind.is_none() {
            continue;
        }
        let is_spec = path.file_name().and_then(|n| n.to_str()) == Some("spec.yaml");
        if version == 2 && !is_spec {
            continue;
        }
        if let Ok(kit) = option_from_descriptor(&descriptor, source, "local", fallback, None) {
            if found.is_some() {
                // Ambiguous directory; mirror discovery's rejection.
                return None;
            }
            found = Some(kit);
        }
    }
    found
}

fn is_candidate_file(path: &Path) -> bool {
    let Some(name) = path.file_name().and_then(|name| name.to_str()) else {
        return false;
    };
    name == "Dockerfile"
        || name.ends_with(".yaml")
        || name.ends_with(".yml")
        || name.ends_with(".dockerfile")
}

fn is_spec_yaml(relative: &str) -> bool {
    relative.rsplit('/').next() == Some("spec.yaml")
}
