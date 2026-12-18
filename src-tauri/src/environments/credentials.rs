//! Resolving launch-time credential declarations for any saved template (managed wizard templates, older records, Custom YAML, and linked local `sbxenv.yaml` files).

use std::collections::{BTreeMap, HashSet};
use std::path::Path;

use serde::{Deserialize, Serialize};

use sandy_external::environment::{
    Environment, KitEntry, environment_secret_names, is_relative_local_path,
};

use crate::catalog::{
    Catalog, KitCredential, KitOption, builtin_credentials, inspect_local_kit_dir,
    read_any_cached_catalog,
};
use crate::sbx::validate_secret_name;

use super::library::TemplateRecord;
use super::validation::{builtin, selected};

/// One deduplicated credential declared by a template's base workload or mixins.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct TemplateCredential {
    pub service: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub label: Option<String>,
    #[serde(default)]
    pub description: String,
    #[serde(default)]
    pub required: bool,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub env_var: Option<String>,
    #[serde(default)]
    pub supports_oauth: bool,
    /// Human-readable names of the kits/workloads declaring this credential.
    #[serde(default)]
    pub sources: Vec<String>,
    /// True when at least one mixin declares this credential.
    #[serde(default)]
    pub from_mixin: bool,
    /// True when the template YAML itself defines this service under `secrets:`.
    #[serde(default)]
    pub defined_in_template: bool,
}

/// Collect and merge every credential declared by the template's workload and mixins. Never touches the network: uses recorded kit metadata first, then built-in workload metadata, local kit descriptors on disk, and the local discovery cache as an offline fallback for older/linked templates.
pub(super) fn resolve_template_credentials(
    root: Option<&Path>,
    record: &TemplateRecord,
    environment: &Environment,
    content: &str,
) -> Vec<TemplateCredential> {
    let mut cached_catalog: Option<Option<Catalog>> = None;
    let mut lookup_cached = |source: &str| -> Option<KitOption> {
        let catalog = cached_catalog
            .get_or_insert_with(|| root.and_then(read_any_cached_catalog))
            .as_ref()?;
        catalog
            .kits
            .iter()
            .find(|kit| kit.source == source)
            .cloned()
    };

    let template_dir = Path::new(&record.path).parent();
    let mut merged: Vec<TemplateCredential> = Vec::new();

    if let Some(agent) = record.agent.as_ref() {
        let kits = selected(agent, &record.mixins);
        let kit_args_aligned = kits.len() == environment.kits.len()
            && kits
                .iter()
                .zip(&environment.kits)
                .all(|(kit, entry)| kit.source == entry.source());

        // Resolve base agent / workload credentials.
        let agent_args = if !builtin(agent) && kit_args_aligned {
            environment
                .kits
                .first()
                .map(KitEntry::arguments)
                .unwrap_or_default()
        } else {
            BTreeMap::new()
        };
        let agent_creds = if builtin(agent) {
            if agent.credentials.is_empty() {
                builtin_credentials(&agent.name)
            } else {
                agent.credentials.clone()
            }
        } else if !agent.credentials.is_empty() {
            agent.credentials.clone()
        } else {
            fallback_kit_credentials(&agent.source, template_dir, &mut lookup_cached)
        };
        let agent_label = kit_source_label(agent);
        push_credentials(
            &mut merged,
            &agent_creds,
            agent,
            &agent_args,
            &agent_label,
            false,
        );

        // Resolve mixin credentials.
        let mixin_offset = usize::from(!builtin(agent));
        for (index, mixin) in record.mixins.iter().enumerate() {
            let supplied = if kit_args_aligned {
                environment
                    .kits
                    .get(mixin_offset + index)
                    .map(KitEntry::arguments)
                    .unwrap_or_default()
            } else {
                BTreeMap::new()
            };
            let creds = if !mixin.credentials.is_empty() {
                mixin.credentials.clone()
            } else {
                fallback_kit_credentials(&mixin.source, template_dir, &mut lookup_cached)
            };
            let label = kit_source_label(mixin);
            push_credentials(&mut merged, &creds, mixin, &supplied, &label, true);
        }
    } else {
        // Linked local file or Custom YAML without recorded wizard metadata.
        let agent_name = environment.agent_name();
        let builtin_creds = builtin_credentials(&agent_name);
        for cred in &builtin_creds {
            merge_credential(&mut merged, cred, &cred.service, &agent_name, false);
        }
        for entry in &environment.kits {
            let source = entry.source();
            let resolved_kit =
                inspect_local_source(&source, template_dir).or_else(|| lookup_cached(&source));
            if let Some(kit) = resolved_kit {
                let supplied = entry.arguments();
                let label = kit_source_label(&kit);
                let is_mixin = kit.kind == "mixin";
                push_credentials(
                    &mut merged,
                    &kit.credentials,
                    &kit,
                    &supplied,
                    &label,
                    is_mixin,
                );
            }
        }
    }

    let defined_in_yaml: HashSet<String> = environment_secret_names(content);
    for credential in &mut merged {
        credential.defined_in_template = defined_in_yaml.contains(&credential.service);
    }

    // Required credentials first, then mixin-declared optional credentials, then base workload optional credentials; declaration order is preserved within each group.
    merged.sort_by_key(|credential| (!credential.required, !credential.from_mixin));
    merged
}

fn kit_source_label(kit: &KitOption) -> String {
    kit.display_name
        .as_deref()
        .map(str::trim)
        .filter(|label| !label.is_empty())
        .unwrap_or(&kit.name)
        .to_string()
}

fn inspect_local_source(source: &str, template_dir: Option<&Path>) -> Option<KitOption> {
    if is_relative_local_path(source) {
        let path = template_dir?.join(source);
        inspect_local_kit_dir(&path)
    } else if Path::new(source).is_absolute() {
        inspect_local_kit_dir(Path::new(source))
    } else {
        None
    }
}

fn fallback_kit_credentials(
    source: &str,
    template_dir: Option<&Path>,
    lookup_cached: &mut impl FnMut(&str) -> Option<KitOption>,
) -> Vec<KitCredential> {
    inspect_local_source(source, template_dir)
        .or_else(|| lookup_cached(source))
        .map(|kit| kit.credentials)
        .unwrap_or_default()
}

fn push_credentials(
    merged: &mut Vec<TemplateCredential>,
    credentials: &[KitCredential],
    kit: &KitOption,
    supplied_args: &BTreeMap<String, String>,
    source_label: &str,
    from_mixin: bool,
) {
    for cred in credentials {
        let Some(service) = expand_service_name(&cred.service, kit, supplied_args) else {
            continue;
        };
        if validate_secret_name(&service).is_err() {
            continue;
        }
        merge_credential(merged, cred, &service, source_label, from_mixin);
    }
}

fn merge_credential(
    merged: &mut Vec<TemplateCredential>,
    cred: &KitCredential,
    service: &str,
    source_label: &str,
    from_mixin: bool,
) {
    if let Some(existing) = merged.iter_mut().find(|item| item.service == service) {
        existing.required |= cred.required;
        existing.supports_oauth |= cred.supports_oauth;
        existing.from_mixin |= from_mixin;
        if existing.label.is_none() {
            existing.label.clone_from(&cred.label);
        }
        if existing.description.trim().is_empty() && !cred.description.trim().is_empty() {
            existing.description.clone_from(&cred.description);
        }
        if existing.env_var.is_none() {
            existing.env_var.clone_from(&cred.env_var);
        }
        if !source_label.is_empty() && !existing.sources.iter().any(|s| s == source_label) {
            existing.sources.push(source_label.to_string());
        }
        return;
    }
    merged.push(TemplateCredential {
        service: service.to_string(),
        label: cred.label.clone(),
        description: cred.description.clone(),
        required: cred.required,
        env_var: cred.env_var.clone(),
        supports_oauth: cred.supports_oauth,
        sources: if source_label.is_empty() {
            Vec::new()
        } else {
            vec![source_label.to_string()]
        },
        from_mixin,
        defined_in_template: false,
    });
}

/// Expand `${{ kit.args.<name> }}` references in a credential's `service` name using the template's supplied arguments and the kit's declared defaults. Returns `None` if an expression cannot be resolved.
fn expand_service_name(
    raw: &str,
    kit: &KitOption,
    supplied_args: &BTreeMap<String, String>,
) -> Option<String> {
    if !raw.contains("${{") {
        let trimmed = raw.trim();
        return (!trimmed.is_empty()).then(|| trimmed.to_string());
    }
    let mut out = String::with_capacity(raw.len());
    let mut rest = raw;
    while let Some(open) = rest.find("${{") {
        out.push_str(&rest[..open]);
        let after_open = &rest[open + 3..];
        let close = after_open.find("}}")?;
        let expr = after_open[..close].trim();
        let arg_name = expr.strip_prefix("kit.args.")?.trim();
        let value = supplied_args.get(arg_name).or_else(|| {
            kit.arguments
                .iter()
                .find(|arg| arg.name == arg_name)
                .and_then(|arg| arg.default.as_ref())
        })?;
        out.push_str(value);
        rest = &after_open[close + 2..];
    }
    out.push_str(rest);
    let trimmed = out.trim();
    (!trimmed.is_empty() && !trimmed.contains("${{")).then(|| trimmed.to_string())
}
