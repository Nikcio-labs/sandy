//! Source trust: reading and extending the sbx `kit.allowedSources` list.
//! Provider enablement only controls discovery; launching a template checks
//! this trust list instead, so disabling a provider never revokes access.

use crate::catalog::github_repository;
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

/// Cover both canonical spellings of a repository, without granting the
/// entire owner's repositories. sbx releases may retain or strip `.git`.
fn spellings(repository: &str) -> Result<[String; 2], String> {
    let repository = github_repository(repository)?;
    let prefix = format!("github.com/{repository}");
    Ok([prefix.clone(), format!("{prefix}.git")])
}

fn read_policy(
    run: &mut impl FnMut(&[&str]) -> Result<String, String>,
) -> Result<SourcePolicy, String> {
    let get = commands::settings_get(SOURCES);
    source_policy(&run(&get.arg_refs())?)
}

fn is_trusted(prefixes: &[String], spellings: &[String; 2]) -> bool {
    spellings
        .iter()
        .all(|source| prefixes.iter().any(|prefix| prefix_matches(prefix, source)))
}

pub(super) fn trusted_sources_with(
    run: &mut impl FnMut(&[&str]) -> Result<String, String>,
) -> Result<Vec<String>, String> {
    Ok(read_policy(run)?.prefixes)
}

pub(super) fn ensure_source_trusted_with(
    repository: &str,
    run: &mut impl FnMut(&[&str]) -> Result<String, String>,
) -> Result<(), String> {
    let spellings = spellings(repository)?;
    let policy = read_policy(run)?;
    if is_trusted(&policy.prefixes, &spellings) {
        return Ok(());
    }
    Err(format!(
        "{} is not a trusted provider. Add it in Settings → Kit providers before launching this template.",
        spellings[0]
    ))
}

pub(super) fn trust_source_with(
    repository: &str,
    run: &mut impl FnMut(&[&str]) -> Result<String, String>,
) -> Result<String, String> {
    let spellings = spellings(repository)?;
    let _guard = SOURCE_POLICY.lock().map_err(|e| e.to_string())?;
    let policy = read_policy(run)?;
    let mut prefixes = policy.prefixes;
    if is_trusted(&prefixes, &spellings) {
        return Ok(format!("{} is already trusted", spellings[0]));
    }
    if !policy.writable {
        return Err(format!(
            "{} is blocked by kit.allowedSources (source: {}). Ask the administrator or update the controlling environment policy; Sandy will not replace it",
            spellings[0],
            policy.source.as_deref().unwrap_or("unknown")
        ));
    }
    for source in &spellings {
        if !prefixes.iter().any(|prefix| prefix_matches(prefix, source)) {
            prefixes.push(source.clone());
        }
    }
    let value = serde_json::to_string(&prefixes).map_err(|e| e.to_string())?;
    run(&commands::settings_set(SOURCES, &value).arg_refs()).map_err(|e| {
        format!(
            "Cannot trust {}; the source policy may be administrator-controlled: {e}",
            spellings[0]
        )
    })?;
    let evaluated = read_policy(run)?.prefixes;
    if !is_trusted(&evaluated, &spellings) {
        return Err(format!(
            "{} remains untrusted; ask the administrator to authorize this repository",
            spellings[0]
        ));
    }
    Ok(format!(
        "Trusted {}; existing trusted providers preserved",
        spellings[0]
    ))
}
