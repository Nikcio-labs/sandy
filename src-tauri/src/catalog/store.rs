//! Provider persistence: reading, validating, and saving providers.json.

use std::collections::HashSet;
use std::path::Path;

use super::types::Provider;
use crate::storage::write_json;

pub fn get_providers(root: &Path) -> Result<Vec<Provider>, String> {
    let path = root.join("providers.json");
    match std::fs::read(&path) {
        Ok(bytes) => {
            let providers: Vec<Provider> = serde_json::from_slice(&bytes)
                .map_err(|e| format!("Cannot read {}: {e}", path.display()))?;
            // Docker Hub providers were removed; an older configuration's
            // entries are dropped rather than failing every read.
            let providers: Vec<_> = providers
                .into_iter()
                .filter(|provider| provider.kind != "dockerhub")
                .collect();
            validate_providers(&providers)?;
            Ok(providers)
        }
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(vec![Provider {
            id: "nikcio-docker-sandboxing".into(),
            label: "nikcio/docker-sandboxing".into(),
            kind: "github".into(),
            repository: "nikcio/docker-sandboxing".into(),
            reference: String::new(),
            enabled: true,
        }]),
        Err(e) => Err(format!("Cannot read {}: {e}", path.display())),
    }
}

pub fn save_providers(root: &Path, providers: Vec<Provider>) -> Result<Vec<Provider>, String> {
    validate_providers(&providers)?;
    write_json(&root.join("providers.json"), &providers)?;
    Ok(providers)
}

fn validate_providers(providers: &[Provider]) -> Result<(), String> {
    let mut ids = HashSet::new();
    for provider in providers {
        if provider.id.trim().is_empty() || !ids.insert(&provider.id) {
            return Err("Provider IDs must be nonempty and unique".into());
        }
        validate_provider(provider)?;
    }
    Ok(())
}

pub(super) fn validate_provider(provider: &Provider) -> Result<(), String> {
    if provider.reference.chars().any(char::is_control) {
        return Err("Provider reference contains control characters".into());
    }
    match provider.kind.as_str() {
        "github" => github_repository(&provider.repository).map(|_| ()),
        "local" => local_folder(&provider.repository).map(|_| ()),
        // Docker Hub providers were removed; keep them out of new saves but
        // tolerate them when reading an older configuration (get_providers).
        "dockerhub" => Err(
            "Docker Hub providers are no longer supported; use a GitHub repository or local folder provider".into(),
        ),
        _ => Err(format!("Unsupported provider kind: {}", provider.kind)),
    }
}

pub(crate) fn local_folder(path: &str) -> Result<String, String> {
    let trimmed = path.trim();
    if trimmed.is_empty() {
        return Err("Choose an absolute local folder path".into());
    }
    if trimmed.chars().any(char::is_control) {
        return Err("Local folder path contains control characters".into());
    }
    if !Path::new(trimmed).is_absolute() {
        return Err("Local kit provider path must be an absolute directory path".into());
    }
    Ok(trimmed.into())
}

pub(crate) fn github_repository(repository: &str) -> Result<String, String> {
    let repository = repository.trim().trim_end_matches('/');
    let repository = repository
        .strip_prefix("https://github.com/")
        .unwrap_or(repository)
        .trim_end_matches(".git");
    let parts: Vec<_> = repository.split('/').collect();
    if parts.len() != 2 || parts.iter().any(|p| !valid_component(p)) {
        return Err("GitHub repository must be owner/repo or https://github.com/owner/repo".into());
    }
    Ok(repository.into())
}

fn valid_component(component: &str) -> bool {
    !component.is_empty()
        && component != "."
        && component != ".."
        && component
            .bytes()
            .all(|c| c.is_ascii_alphanumeric() || b"-_.".contains(&c))
}
