//! GitHub provider discovery: resolving the selected commit, then mapping raw
//! kit descriptors into catalog entries. GitHub transport and wire types live
//! in `sandy_external::github`; every filtering and mapping decision stays here.

use std::collections::HashSet;

use sandy_external::github::{Github, Tag, git_source};
use sandy_external::kit::{Descriptor, comment_descriptor};

use super::descriptor::{option_from_descriptor, schema_version};
use super::store::github_repository;
use super::types::{Catalog, Provider};
use super::{METADATA_BATCH, repository_name};

pub(super) fn discover_github(github: &Github, provider: &Provider) -> Result<Catalog, String> {
    let repository = github_repository(&provider.repository)?;
    // Stamp the version the commit was resolved from on every kit found, so
    // callers can rediscover a specific version later instead of guessing it
    // back from the pinned commit sha.
    let (commit, reference) = if provider.reference.is_empty() {
        let tags = github.tags(&repository)?;
        if let Some(tag) = tags.first()
            && let Some(sha) = tag_sha(tag)
        {
            (
                sha.to_string(),
                tag.name.clone().filter(|name| !name.is_empty()),
            )
        } else {
            // A default-branch fallback is not a tag and no reference was
            // configured, so the version stays unknown.
            let metadata = github.repository(&repository)?;
            let branch = metadata
                .default_branch
                .as_deref()
                .ok_or("GitHub repository has no default branch")?;
            (github_commit(github, &repository, branch)?, None)
        }
    } else {
        // A manual branch, tag, or commit is independent of tag enumeration.
        // Resolve it directly even when listing tags is unavailable or rate-limited.
        (
            github_commit(github, &repository, &provider.reference)?,
            Some(provider.reference.clone()),
        )
    };
    let tree = github.tree(&repository, &commit)?;
    let entries = tree.tree.as_deref().ok_or("GitHub tree has no entries")?;
    let mut candidates: Vec<_> = entries
        .iter()
        .filter(|entry| entry.kind == "blob")
        .filter_map(|entry| entry.path.as_deref())
        .filter(|path| {
            path.ends_with(".yaml")
                || path.ends_with(".yml")
                || path.ends_with(".dockerfile")
                || path.rsplit('/').next() == Some("Dockerfile")
        })
        .map(String::from)
        .collect();
    let mut catalog = Catalog::default();
    if tree.truncated {
        catalog.warnings.push(format!(
            "{}: GitHub truncated the repository tree; some kits may be missing",
            provider.label
        ));
    }
    candidates.sort_by_key(|path| (!path.ends_with("spec.yaml"), path.clone()));
    if candidates.len() > 512 {
        catalog.warnings.push(format!("{}: repository contains {} possible descriptors; only the first 512 are read (spec.yaml first). Use a focused kit repository for complete discovery", provider.label, candidates.len()));
        candidates.truncate(512);
    }
    // Fetch raw descriptors in small batches. Ignore ordinary YAML; malformed kit descriptors remain visible.
    let mut directories = HashSet::new();
    for chunk in candidates.chunks(METADATA_BATCH) {
        let repository = &repository;
        let commit = &commit;
        let results = std::thread::scope(|scope| {
            chunk
                .iter()
                .map(|path| scope.spawn(move || (path, github.file(repository, commit, path))))
                .collect::<Vec<_>>()
                .into_iter()
                .map(|job| {
                    job.join()
                        .map_err(|_| "Descriptor worker failed".to_string())
                })
                .collect::<Vec<_>>()
        });
        for result in results {
            let (path, text) = result?;
            let text = match text {
                Ok(text) => text,
                Err(e) => {
                    catalog
                        .warnings
                        .push(format!("{} / {path}: {e}", provider.label));
                    continue;
                }
            };
            let text = comment_descriptor(&text).unwrap_or(text);
            let descriptor = match Descriptor::parse(&text) {
                Ok(descriptor) => descriptor,
                Err(e) => {
                    if text.contains("schemaVersion:") && text.contains("kind:") {
                        catalog
                            .warnings
                            .push(format!("{} / {path}: {e}", provider.label));
                    }
                    continue;
                }
            };
            if !matches!(schema_version(&descriptor), Some(2 | 3)) || descriptor.kind.is_none() {
                continue;
            }
            // V2's loader only accepts spec.yaml. Other YAML files may be
            // documentation examples rather than loadable directory artifacts.
            if schema_version(&descriptor) == Some(2)
                && path.rsplit('/').next() != Some("spec.yaml")
            {
                continue;
            }
            let directory = path.rsplit_once('/').map(|(dir, _)| dir).unwrap_or("");
            let source = git_source(repository, commit, directory);
            let fallback = directory
                .rsplit('/')
                .next()
                .filter(|s| !s.is_empty())
                .unwrap_or_else(|| repository_name(repository).unwrap_or(repository));
            match option_from_descriptor(
                &descriptor,
                &source,
                &provider.id,
                fallback,
                reference.as_deref(),
            ) {
                Ok(kit) if directories.insert(directory.to_string()) => catalog.kits.push(kit),
                Ok(kit) => {
                    catalog
                        .kits
                        .retain(|existing| existing.source != kit.source);
                    catalog.warnings.push(format!("{} / {path}: multiple kit descriptors in one directory; sbx requires an unambiguous directory", provider.label));
                }
                Err(e) => catalog
                    .warnings
                    .push(format!("{} / {path}: {e}", provider.label)),
            }
        }
    }
    Ok(catalog)
}

fn tag_sha(tag: &Tag) -> Option<&str> {
    tag.commit.as_ref()?.sha.as_deref()
}

fn github_commit(github: &Github, repository: &str, reference: &str) -> Result<String, String> {
    github
        .commit(repository, reference)?
        .sha
        .ok_or_else(|| "GitHub could not resolve the selected reference to a commit".into())
}
