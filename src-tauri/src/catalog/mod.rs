//! Public provider discovery. GitHub uses HTTPS APIs, never a local git/curl install. Blocking entry points belong on Tauri's blocking worker pool.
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

pub(crate) use cache::read_any_cached_catalog;
pub(crate) use local::inspect_local_kit_dir;
pub(crate) use store::github_repository;
pub use store::{get_providers, save_providers};
#[cfg(test)]
pub use types::KitArgument;
pub use types::{Catalog, KitCredential, KitOption, Provider};

use std::collections::HashMap;
use std::path::Path;

use sandy_external::github::Github;

use self::github::discover_github;
use self::local::discover_local;
use self::store::validate_provider;

/// Maximum serialized kit metadata retained from one provider during discovery.
pub(super) const PROVIDER_METADATA_BUDGET: usize = 4 * 1024 * 1024;

/// Maximum serialized kit metadata retained across the assembled catalog.
pub(super) const CATALOG_METADATA_BUDGET: usize = 8 * 1024 * 1024;

/// Shared collector for GitHub and local folder discovery so per-provider metadata budgeting, ambiguous-directory handling, and truncation warnings stay identical across every provider kind.
pub(super) struct ProviderKits<'a> {
    provider_label: &'a str,
    limit: usize,
    retained_bytes: usize,
    /// Maps each directory key to the retained byte size of its admitted kit (or `None` if that directory was invalidated as ambiguous).
    directories: HashMap<String, Option<usize>>,
    kits: Vec<KitOption>,
    warnings: Vec<String>,
    budget_reached: bool,
}

impl<'a> ProviderKits<'a> {
    pub(super) fn new(provider_label: &'a str) -> Self {
        Self::with_limit(provider_label, PROVIDER_METADATA_BUDGET)
    }

    pub(super) fn with_limit(provider_label: &'a str, limit: usize) -> Self {
        Self {
            provider_label,
            limit,
            retained_bytes: 0,
            directories: HashMap::new(),
            kits: Vec::new(),
            warnings: Vec::new(),
            budget_reached: false,
        }
    }

    pub(super) fn push_warning(&mut self, warning: String) {
        self.warnings.push(warning);
    }

    /// Admit one parsed kit from `directory` (`path` is used in warnings). Returns `false` once the per-provider metadata budget is reached so the caller can stop fetching/parsing remaining candidate files immediately.
    pub(super) fn admit(&mut self, directory: String, path: &str, kit: KitOption) -> bool {
        if let Some(previous_bytes) = self.directories.get_mut(&directory) {
            if let Some(bytes) = previous_bytes.take() {
                self.retained_bytes = self.retained_bytes.saturating_sub(bytes);
                self.kits.retain(|existing| existing.source != kit.source);
            }
            self.warnings.push(format!(
                "{} / {path}: multiple kit descriptors in one directory; sbx requires an unambiguous directory",
                self.provider_label
            ));
            return true;
        }
        let bytes = kit.retained_bytes();
        if self.retained_bytes.saturating_add(bytes) > self.limit {
            self.budget_reached = true;
            return false;
        }
        self.retained_bytes = self.retained_bytes.saturating_add(bytes);
        self.directories.insert(directory, Some(bytes));
        self.kits.push(kit);
        true
    }

    pub(super) fn finish(mut self, skipped_candidates: usize) -> Catalog {
        if self.budget_reached {
            let extra = if skipped_candidates > 0 {
                format!(" ({skipped_candidates} remaining candidate files were not read)")
            } else {
                String::new()
            };
            self.warnings.push(format!(
                "{}: kit metadata reached the {} MiB discovery limit; additional kits were omitted{extra}. Use a focused kit repository for complete discovery",
                self.provider_label,
                self.limit / (1024 * 1024)
            ));
        }
        Catalog {
            kits: self.kits,
            warnings: self.warnings,
        }
    }
}

/// Apply the cross-provider catalog metadata budget once to an assembled catalog. Built-in agent shortcuts are a small fixed local set and are never dropped.
pub(super) fn bound_catalog(catalog: &mut Catalog, limit: usize) {
    let mut used = 0usize;
    let mut kept = Vec::with_capacity(catalog.kits.len());
    let mut omitted = 0usize;
    for kit in catalog.kits.drain(..) {
        if kit.provider_id == "builtin" {
            kept.push(kit);
            continue;
        }
        let bytes = kit.retained_bytes();
        if used.saturating_add(bytes) > limit {
            omitted += 1;
            continue;
        }
        used = used.saturating_add(bytes);
        kept.push(kit);
    }
    catalog.kits = kept;
    if omitted > 0 {
        let noun = if omitted == 1 { "kit was" } else { "kits were" };
        catalog.warnings.push(format!(
            "Combined kit metadata exceeded the {} MiB catalog limit; {omitted} {noun} omitted. Disable unused providers or use focused kit repositories",
            limit / (1024 * 1024)
        ));
    }
}

fn finalize_catalog(mut catalog: Catalog) -> Catalog {
    append_builtins(&mut catalog);
    catalog
        .kits
        .sort_by(|a, b| (&a.kind, &a.name, &a.source).cmp(&(&b.kind, &b.name, &b.source)));
    catalog.kits.dedup_by(|a, b| a.id == b.id);
    bound_catalog(&mut catalog, CATALOG_METADATA_BUDGET);
    catalog
}

/// The built-in agents offered by the installed `sbx` CLI (`sbx run --help`; also listed on <https://docs.docker.com/ai/sandboxes/agents/>). The names resolve to published v3 kits since sbx v0.51.0. Gemini is retired in sbx v0.53.0 and must be dropped when the app requires that version.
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

/// Cached-first version list for one provider. Without `refresh` the network is never touched: a cached list for this exact provider configuration is served as-is, and only a miss (never fetched, providers changed) fetches live — and then stores the result.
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

/// Cache-first for remote GitHub providers; local folder providers are always scanned fresh from disk so edits to local kits show up immediately without hitting GitHub. `refresh` bypasses the GitHub cache and updates it.
pub fn discover_kits(
    root: &Path,
    providers: Vec<Provider>,
    refresh: bool,
) -> Result<Catalog, String> {
    // Validate before the cache lookup: an invalid configuration is an error even when a cached result exists for it.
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
        let catalog = finalize_catalog(discover_with(&Github::public()?, &providers)?);
        // Per-version lookups discover with an ad hoc provider reference. They must not replace the single configured catalog snapshot; only the saved configuration (including its defaults) owns that cache entry.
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
            let remote = finalize_catalog(discover_with(&Github::public()?, &remote_providers)?);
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
    Ok(finalize_catalog(catalog))
}

/// Credentials declared by the published `docker.io/sbx/<agent>:latest` v3 workloads. Built-in shortcuts resolve directly by name without a descriptor fetch during discovery, so Sandy mirrors their published `credential@1` declarations here.
pub(crate) fn builtin_credentials(agent: &str) -> Vec<KitCredential> {
    let opt = |service: &str,
               label: Option<&str>,
               description: &str,
               env_var: Option<&str>,
               supports_oauth: bool| KitCredential {
        service: service.into(),
        label: label.map(str::to_owned),
        description: description.into(),
        required: false,
        env_var: env_var.map(str::to_owned),
        supports_oauth,
    };
    match agent {
        "claude" => vec![opt(
            "anthropic",
            Some("Anthropic access"),
            "Anthropic API access (API key or claude.ai OAuth)",
            Some("ANTHROPIC_API_KEY"),
            true,
        )],
        "codex" => vec![opt(
            "openai",
            None,
            "OpenAI API access (API key or ChatGPT OAuth)",
            Some("OPENAI_API_KEY"),
            true,
        )],
        "copilot" => vec![
            opt(
                "github",
                None,
                "GitHub API access for git and gh",
                Some("GH_TOKEN"),
                false,
            ),
            opt(
                "copilot",
                None,
                "Copilot request access, separable from the broader github token",
                Some("COPILOT_GITHUB_TOKEN"),
                false,
            ),
        ],
        "cursor" => vec![opt(
            "cursor",
            None,
            "Cursor API access (API key or Cursor OAuth)",
            Some("CURSOR_API_KEY"),
            true,
        )],
        "devin" => vec![opt(
            "devin",
            None,
            "Devin account credential captured during in-sandbox login",
            None,
            true,
        )],
        "docker-agent" => vec![
            opt(
                "anthropic",
                None,
                "Anthropic API access",
                Some("ANTHROPIC_API_KEY"),
                false,
            ),
            opt(
                "github",
                None,
                "GitHub and Copilot access",
                Some("GITHUB_TOKEN"),
                false,
            ),
            opt(
                "google",
                None,
                "Google AI API access",
                Some("GOOGLE_API_KEY"),
                false,
            ),
            opt(
                "mistral",
                None,
                "Mistral API access",
                Some("MISTRAL_API_KEY"),
                false,
            ),
            opt(
                "nebius",
                None,
                "Nebius API access",
                Some("NEBIUS_API_KEY"),
                false,
            ),
            opt(
                "openai",
                None,
                "OpenAI API access",
                Some("OPENAI_API_KEY"),
                false,
            ),
            opt(
                "openrouter",
                None,
                "OpenRouter API access",
                Some("OPENROUTER_API_KEY"),
                false,
            ),
            opt("xai", None, "xAI API access", Some("XAI_API_KEY"), false),
        ],
        "droid" => vec![opt(
            "droid",
            None,
            "Factory API access for Droid (API key or WorkOS OAuth)",
            Some("FACTORY_API_KEY"),
            true,
        )],
        "gemini" => vec![opt(
            "google",
            None,
            "Google AI API access (Gemini API key)",
            Some("GEMINI_API_KEY"),
            false,
        )],
        "opencode" => vec![
            opt(
                "github",
                None,
                "GitHub and Copilot access",
                Some("GITHUB_TOKEN"),
                false,
            ),
            opt(
                "google",
                None,
                "Google AI API access",
                Some("GOOGLE_GENERATIVE_AI_API_KEY"),
                false,
            ),
            opt("groq", None, "Groq API access", Some("GROQ_API_KEY"), false),
            opt(
                "openai",
                None,
                "OpenAI API access (API key or ChatGPT OAuth)",
                Some("OPENAI_API_KEY"),
                true,
            ),
            opt(
                "anthropic",
                None,
                "Anthropic API access",
                Some("ANTHROPIC_API_KEY"),
                false,
            ),
            opt(
                "openrouter",
                None,
                "OpenRouter API access",
                Some("OPENROUTER_API_KEY"),
                false,
            ),
            opt("xai", None, "xAI API access", Some("XAI_API_KEY"), false),
        ],
        // `shell`, `kiro`, and custom agents declare no built-in credentials.
        _ => Vec::new(),
    }
}

fn append_builtins(catalog: &mut Catalog) {
    // Since sbx v0.51.0 the built-in agent names resolve to published v3 kits (docker.io/sbx/<name>:latest), so they must combine only with v3 mixins. They must also be merged before caching: a cache hit has to return the same catalog a fresh discovery would, otherwise the frontend would keep flagging the built-ins as unverified on every discovery.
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
            credentials: builtin_credentials(name),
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
