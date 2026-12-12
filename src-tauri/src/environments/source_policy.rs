//! Source authorization: extending the sbx kit.allowedSources policy for
//! enabled GitHub providers.
use crate::catalog::{Provider, github_repository};
use sandy_external::environment::{AllowedSources, SourceList};
use sandy_external::sbx::commands;

use super::SOURCE_POLICY;

const SOURCES: &str = "kit.allowedSources";

struct SourcePolicy {
    prefixes: Vec<String>,
    source: Option<String>,
    writable: bool,
}

fn source_policy(output: &str) -> Result<SourcePolicy, String> {
    let record: AllowedSources = serde_json::from_str(output)
        .map_err(|e| format!("Cannot read source policy metadata: {e}"))?;
    let prefixes = match record.value {
        SourceList::List(values) => values,
        SourceList::Encoded(text) => serde_json::from_str(&text)
            .map_err(|e| format!("Invalid kit.allowedSources value: {e}"))?,
    };
    let writable = matches!(record.source.as_deref(), Some("default" | "override"))
        && ![record.locked, record.managed, record.read_only].contains(&Some(true));
    Ok(SourcePolicy {
        prefixes,
        source: record.source,
        writable,
    })
}

pub(super) fn prefix_matches(prefix: &str, source: &str) -> bool {
    prefix == "*"
        || source == prefix.trim_end_matches('/')
        || source.starts_with(&format!("{}/", prefix.trim_end_matches('/')))
}

pub(super) fn allow_source_with(
    provider: &Provider,
    run: &mut impl FnMut(&[&str]) -> Result<String, String>,
) -> Result<String, String> {
    if !provider.enabled {
        return Err("Enable this GitHub provider before authorizing its source".into());
    }
    let _guard = SOURCE_POLICY.lock().map_err(|e| e.to_string())?;
    let repository = github_repository(&provider.repository)?;
    let prefix = format!("github.com/{repository}");
    // Cover both canonical spellings of this repository, without granting the
    // entire owner's repositories. sbx releases may retain or strip .git.
    let spellings = [prefix.clone(), format!("{prefix}.git")];
    let get = commands::settings_get(SOURCES);
    let policy = source_policy(&run(&get.arg_refs())?)?;
    let mut prefixes = policy.prefixes;
    if spellings
        .iter()
        .all(|source| prefixes.iter().any(|p| prefix_matches(p, source)))
    {
        return Ok(format!("{prefix} is already allowed"));
    }
    if !policy.writable {
        return Err(format!(
            "{prefix} is blocked by kit.allowedSources (source: {}). Ask the administrator or update the controlling environment policy; Sandy will not replace it",
            policy.source.as_deref().unwrap_or("unknown")
        ));
    }
    for source in &spellings {
        if !prefixes.iter().any(|p| prefix_matches(p, source)) {
            prefixes.push(source.clone());
        }
    }
    let value = serde_json::to_string(&prefixes).map_err(|e| e.to_string())?;
    run(&commands::settings_set(SOURCES, &value).arg_refs()).map_err(|e| {
        format!("Cannot authorize {prefix}; the source policy may be administrator-controlled: {e}")
    })?;
    let evaluated = source_policy(&run(&get.arg_refs())?)?.prefixes;
    if !spellings
        .iter()
        .all(|source| evaluated.iter().any(|p| prefix_matches(p, source)))
    {
        return Err(format!(
            "{prefix} remains blocked by the evaluated kit.allowedSources policy; ask the administrator to authorize this repository"
        ));
    }
    Ok(format!(
        "Authorized {prefix}; existing source prefixes preserved"
    ))
}
