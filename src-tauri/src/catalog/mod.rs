//! Public provider discovery. GitHub uses HTTPS APIs, never a local git/curl install.
//! Blocking entry points belong on Tauri's blocking worker pool.
//!
//! Verified public interfaces:
//! - GitHub /repos/{owner}/{repo}/tags and /git/trees/{commit}?recursive=1.
//! - V2 OCI artifactType is application/vnd.docker.sandbox.kit.v2, with a
//!   application/vnd.docker.sandbox.kit.v2.spec+yaml config. V3 uses ordinary
//!   image manifests with vnd.docker.sandbox.kit.descriptor annotations.
//! - sbx kit inspect REFERENCE --json currently normalizes v3 workload to
//!   kind=sandbox; raw authored v3 descriptors have kind=workload and no name.

mod cache;
mod descriptor;
mod github;
mod local;
mod store;
mod types;

#[cfg(test)]
#[allow(clippy::unwrap_used, clippy::expect_used, clippy::panic)]
mod tests;

pub(crate) use store::github_repository;
pub use store::{get_providers, save_providers};
#[cfg(test)]
pub use types::KitArgument;
pub use types::{Catalog, KitOption, Provider};

use std::path::Path;

use sandy_external::github::Github;

use self::github::discover_github;
use self::local::discover_local;
use self::store::validate_provider;

/// The built-in agents offered by the installed `sbx` CLI (`sbx run --help`;
/// also listed on <https://docs.docker.com/ai/sandboxes/agents/>). The names
/// resolve to published v3 kits since sbx v0.51.0. Gemini is retired in
/// sbx v0.53.0 and must be dropped when the app requires that version.
pub(crate) const BUILTIN_AGENTS: &[&str] = &[
    "claude",
    "codex",
    "copilot",
    "cursor",
    "devin",
    "docker-agent",
    "droid",
    "gemini",
    "kiro",
    "opencode",
    "shell",
];

/// Cached-first version list for one provider. Without `refresh` the network
/// is never touched: a cached list for this exact provider configuration is
/// served as-is, and only a miss (never fetched, providers changed) fetches
/// live — and then stores the result.
pub fn provider_versions(
    root: &Path,
    provider: Provider,
    refresh: bool,
) -> Result<Vec<String>, String> {
    validate_provider(&provider)?;
    if provider.kind == "local" {
        return Ok(Vec::new());
    }
    if !refresh && let Some(values) = cache::read_versions(root, &provider) {
        return Ok(values);
    }
    let values = versions_with(&Github::public()?, &provider)?;
    cache::write_versions(root, &provider, &values);
    Ok(values)
}

fn versions_with(github: &Github, provider: &Provider) -> Result<Vec<String>, String> {
    validate_provider(provider)?;
    if provider.kind == "local" {
        return Ok(Vec::new());
    }
    let repository = github_repository(&provider.repository)?;
    let tags = github.tags(&repository)?;
    Ok(tags.into_iter().filter_map(|tag| tag.name).collect())
}

/// Cache-first for remote GitHub providers; local folder providers are always
/// scanned fresh from disk so edits to local kits show up immediately without
/// hitting GitHub. `refresh` bypasses the GitHub cache and updates it.
pub fn discover_kits(
    root: &Path,
    providers: Vec<Provider>,
    refresh: bool,
) -> Result<Catalog, String> {
    // Validate before the cache lookup: an invalid configuration is an error
    // even when a cached result exists for it.
    for provider in &providers {
        validate_provider(provider)?;
    }
    let has_enabled_local = providers
        .iter()
        .any(|provider| provider.enabled && provider.kind == "local");
    if !has_enabled_local {
        if !refresh && let Some(cached) = cache::read_catalog(root, &providers) {
            return Ok(cached);
        }
        let mut catalog = discover_with(&Github::public()?, &providers)?;
        append_builtins(&mut catalog);
        // Per-version lookups discover with an ad hoc provider reference. They
        // must not replace the single configured catalog snapshot; only the saved
        // configuration (including its defaults) owns that cache entry.
        if get_providers(root).is_ok_and(|saved| saved == providers) {
            cache::write_catalog(root, &providers, &catalog);
        }
        return Ok(catalog);
    }

    let remote_providers: Vec<Provider> = providers
        .iter()
        .filter(|provider| provider.kind != "local")
        .cloned()
        .collect();
    let local_providers: Vec<Provider> = providers
        .iter()
        .filter(|provider| provider.kind == "local")
        .cloned()
        .collect();

    let mut catalog = if remote_providers.iter().any(|provider| provider.enabled) {
        if !refresh && let Some(cached) = cache::read_catalog(root, &remote_providers) {
            cached
        } else {
            let mut remote = discover_with(&Github::public()?, &remote_providers)?;
            append_builtins(&mut remote);
            let saved_remote = get_providers(root).ok().map(|saved| {
                saved
                    .into_iter()
                    .filter(|provider| provider.kind != "local")
                    .collect::<Vec<_>>()
            });
            if saved_remote.as_ref() == Some(&remote_providers) {
                cache::write_catalog(root, &remote_providers, &remote);
            }
            remote
        }
    } else {
        Catalog::default()
    };

    let mut local = discover_local_providers(&local_providers);
    catalog.kits.append(&mut local.kits);
    catalog.warnings.append(&mut local.warnings);
    append_builtins(&mut catalog);
    catalog
        .kits
        .sort_by(|a, b| (&a.kind, &a.name, &a.source).cmp(&(&b.kind, &b.name, &b.source)));
    catalog.kits.dedup_by(|a, b| a.id == b.id);
    Ok(catalog)
}

fn append_builtins(catalog: &mut Catalog) {
    // Since sbx v0.51.0 the built-in agent names resolve to published v3 kits
    // (docker.io/sbx/<name>:latest), so they must combine only with v3 mixins.
    // They must also be merged before caching: a cache hit has to return the
    // same catalog a fresh discovery would, otherwise the frontend would keep
    // flagging the built-ins as unverified on every discovery.
    for name in BUILTIN_AGENTS {
        let id = format!("builtin:{name}");
        if catalog.kits.iter().any(|kit| kit.id == id) {
            continue;
        }
        let description = format!("Built-in {name} agent (v3)");
        catalog.kits.push(KitOption {
            id,
            name: (*name).into(),
            display_name: None,
            description,
            source: (*name).into(),
            schema_version: 3,
            kind: "workload".into(),
            provider_id: "builtin".into(),
            required_agent: None,
            reference: None,
            arguments: Vec::new(),
        });
    }
}

fn discover_local_providers(providers: &[Provider]) -> Catalog {
    let mut catalog = Catalog::default();
    for provider in providers.iter().filter(|p| p.enabled) {
        match discover_local(provider) {
            Ok(mut found) => {
                catalog.kits.append(&mut found.kits);
                catalog.warnings.append(&mut found.warnings);
            }
            Err(error) => catalog
                .warnings
                .push(format!("{}: {error}", provider.label)),
        }
    }
    catalog
}

fn discover_with(github: &Github, providers: &[Provider]) -> Result<Catalog, String> {
    let mut catalog = Catalog::default();
    for provider in providers.iter().filter(|p| p.enabled) {
        let result = validate_provider(provider).and_then(|_| match provider.kind.as_str() {
            "github" => discover_github(github, provider),
            "local" => discover_local(provider),
            other => Err(format!("Unsupported provider kind: {other}")),
        });
        match result {
            Ok(mut found) => {
                catalog.kits.append(&mut found.kits);
                catalog.warnings.append(&mut found.warnings);
            }
            Err(error) => catalog
                .warnings
                .push(format!("{}: {error}", provider.label)),
        }
    }
    catalog
        .kits
        .sort_by(|a, b| (&a.kind, &a.name, &a.source).cmp(&(&b.kind, &b.name, &b.source)));
    catalog.kits.dedup_by(|a, b| a.id == b.id);
    Ok(catalog)
}

fn repository_name(repository: &str) -> Option<&str> {
    repository.rsplit('/').next().filter(|s| !s.is_empty())
}

const METADATA_BATCH: usize = 4;
