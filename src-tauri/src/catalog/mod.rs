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
use types::{CATALOG_METADATA_BUDGET, MetadataBudget, PROVIDER_METADATA_BUDGET};
pub use types::{Catalog, KitOption, Provider};

use std::collections::HashSet;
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
        let catalog = assemble(
            discover_with(&Github::public()?, &providers)?,
            Catalog::default(),
        );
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

    let remote = if remote_providers.iter().any(|provider| provider.enabled) {
        if !refresh && let Some(cached) = cache::read_catalog(root, &remote_providers) {
            cached
        } else {
            // A cache hit has to return the same catalog a fresh discovery of
            // these providers produces, so the built-ins are merged before the
            // result is stored.
            let remote = assemble(
                discover_with(&Github::public()?, &remote_providers)?,
                Catalog::default(),
            );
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

    Ok(assemble(remote, discover_local_providers(&local_providers)))
}

/// Assembles the catalog that discovery serves and caches: the GitHub (or
/// cached) result, the freshly scanned local folders, and the built-in agent
/// shortcuts. Every provider cap bounds one source only, so the combination is
/// bounded here — the same function runs for both provider-kind branches, which
/// is what keeps the cache and the webview payload under one cap.
fn assemble(remote: Catalog, local: Catalog) -> Catalog {
    let mut catalog = remote;
    catalog.kits.extend(local.kits);
    catalog.warnings.extend(local.warnings);
    append_builtins(&mut catalog);
    catalog
        .kits
        .sort_by(|a, b| (&a.kind, &a.name, &a.source).cmp(&(&b.kind, &b.name, &b.source)));
    catalog.kits.dedup_by(|a, b| a.id == b.id);
    bound_catalog(catalog)
}

/// The provider id of the built-in agent shortcuts `append_builtins` adds.
pub(crate) const BUILTIN_PROVIDER: &str = "builtin";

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
            provider_id: BUILTIN_PROVIDER.into(),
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

/// Keeps the kits that fit under the per-catalog cap, in the order they were
/// merged. Every assembled catalog goes through it before it is cached or
/// returned, so no mix of enabled provider kinds can grow the cached file or the
/// webview payload past one bound.
pub(super) fn bound_catalog(mut catalog: Catalog) -> Catalog {
    let mut budget = MetadataBudget::new(CATALOG_METADATA_BUDGET);
    let mut kept = Vec::new();
    let mut skipped = 0usize;
    for kit in catalog.kits.drain(..) {
        // The built-in shortcuts are a fixed local set, not provider metadata;
        // dropping them would remove agent choices rather than limit a source.
        if kit.provider_id == BUILTIN_PROVIDER || budget.admit(&kit) {
            kept.push(kit);
        } else {
            skipped += 1;
        }
    }
    catalog.kits = kept;
    if skipped > 0 {
        let noun = if skipped == 1 { "kit" } else { "kits" };
        catalog.warnings.push(format!(
            "Kit metadata from the enabled providers reached the {} MiB catalog discovery budget; skipped {skipped} additional {noun}. Use focused kit repositories or folders for complete discovery",
            CATALOG_METADATA_BUDGET / (1024 * 1024)
        ));
    }
    catalog
}

/// One provider's discovered kits under the per-provider cap. Both discovery
/// paths share it so the cap, its warning, and the ambiguous-directory rule
/// cannot drift apart and a new provider kind cannot skip the bound.
pub(super) struct ProviderKits {
    pub(super) catalog: Catalog,
    label: String,
    /// Sources already claimed, so two descriptors in one kit directory are
    /// refused instead of producing two kits `sbx` cannot tell apart.
    sources: HashSet<String>,
    budget: MetadataBudget,
    skipped: usize,
}

impl ProviderKits {
    pub(super) fn new(label: &str) -> Self {
        Self {
            catalog: Catalog::default(),
            label: label.into(),
            sources: HashSet::new(),
            budget: MetadataBudget::new(PROVIDER_METADATA_BUDGET),
            skipped: 0,
        }
    }

    /// Records a mapped kit, unless the provider already reached its cap.
    /// Returns `false` when an earlier descriptor claimed the same source: that
    /// kit is dropped and the caller reports the offending path, because `sbx`
    /// requires an unambiguous kit directory.
    pub(super) fn admit(&mut self, kit: KitOption) -> bool {
        if !self.sources.insert(kit.source.clone()) {
            if let Some(index) = self
                .catalog
                .kits
                .iter()
                .position(|existing| existing.source == kit.source)
            {
                let dropped = self.catalog.kits.remove(index);
                self.budget.forget(&dropped);
            }
            return false;
        }
        if self.budget.admit(&kit) {
            self.catalog.kits.push(kit);
        } else {
            self.skipped += 1;
        }
        true
    }

    /// Finishes the provider's result with one aggregate warning when the cap
    /// hid kits. The scan itself continues past the cap so later malformed
    /// descriptors still get their own path-specific warning.
    pub(super) fn finish(mut self) -> Catalog {
        if self.skipped > 0 {
            let noun = if self.skipped == 1 { "kit" } else { "kits" };
            self.catalog.warnings.push(format!(
                "{}: kit metadata reached the {} MiB discovery budget; skipped {} additional {noun}. Use a focused kit repository or folder for complete discovery",
                self.label,
                PROVIDER_METADATA_BUDGET / (1024 * 1024),
                self.skipped
            ));
        }
        self.catalog
    }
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
    Ok(bound_catalog(catalog))
}

fn repository_name(repository: &str) -> Option<&str> {
    repository.rsplit('/').next().filter(|s| !s.is_empty())
}

const METADATA_BATCH: usize = 4;
