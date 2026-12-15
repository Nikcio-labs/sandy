//! Mapping kit descriptor wire types into catalog options: schema support,
//! kind classification, defaults, and the source identity presented by Sandy.

use sandy_external::kit::{Descriptor, SchemaVersion};

use super::types::{KitArgument, KitOption};

pub(super) fn schema_version(descriptor: &Descriptor) -> Option<u8> {
    match descriptor.schema_version.as_ref()? {
        SchemaVersion::Text(value) => value.parse().ok(),
        SchemaVersion::Number(value) => (*value).try_into().ok(),
    }
}

pub(super) fn option_from_descriptor(
    descriptor: &Descriptor,
    source: &str,
    provider_id: &str,
    fallback: &str,
    reference: Option<&str>,
) -> Result<KitOption, String> {
    let schema_version = schema_version(descriptor)
        .filter(|v| *v == 2 || *v == 3)
        .ok_or("Only kit schemas 2 and 3 are supported")?;
    let kind = match (schema_version, descriptor.kind.as_deref()) {
        (2, Some("sandbox")) => "agent",
        (3, Some("sandbox" | "workload")) => "workload",
        (_, Some("mixin")) => "mixin",
        (_, Some("set")) => return Err("Authored kit sets must be published before selection (their derived workload/mixin kind is not yet known)".into()),
        _ => return Err("Unsupported kit kind".into()),
    };
    let name = if schema_version == 2 {
        descriptor
            .name
            .as_deref()
            .ok_or("V2 kit descriptor must declare its name")?
    } else {
        descriptor.name.as_deref().unwrap_or(fallback)
    }
    .to_string();
    if name.is_empty() {
        return Err("Kit has no identity".into());
    }
    for argument in descriptor.args.keys() {
        if !valid_argument_name(argument) {
            return Err(format!(
                "Kit argument name '{argument}' must start with a letter or underscore, followed by letters, digits, underscores, or hyphens"
            ));
        }
    }
    let arguments = descriptor
        .args
        .iter()
        .map(|(name, argument)| KitArgument {
            name: name.clone(),
            description: argument.description.clone().unwrap_or_default(),
            required: argument.required.unwrap_or(false),
            default: argument.default.clone(),
            choices: argument.choices.clone(),
            pattern: argument.pattern.clone(),
        })
        .collect();
    let display_name = descriptor
        .display_name
        .as_deref()
        .map(str::trim)
        .filter(|label| !label.is_empty())
        .map(str::to_owned);
    // A mixin's displayName becomes its label, so it must not also stand in for
    // the description. Agent and workload pickers only show the description, so
    // they keep the fallback until they render a label of their own.
    let description = match (descriptor.description.clone(), kind) {
        (Some(description), _) => description,
        (None, "mixin") => String::new(),
        (None, _) => display_name.clone().unwrap_or_default(),
    };
    Ok(KitOption {
        id: format!("{provider_id}:{source}"),
        name,
        display_name: if kind == "mixin" { display_name } else { None },
        source: source.into(),
        schema_version,
        kind: kind.into(),
        provider_id: provider_id.into(),
        description,
        required_agent: descriptor
            .requires
            .as_ref()
            .and_then(|requires| requires.agent.clone()),
        reference: reference.map(str::to_owned),
        arguments,
    })
}

/// `sbx` refuses a kit whose argument name falls outside the schema-v2 grammar
/// (a letter or underscore, then letters, digits, underscores, or hyphens).
/// Discovery mirrors that check so the wizard never offers a kit that the CLI
/// rejects at launch. The grammar is ASCII-only, as `sbx` is.
fn valid_argument_name(name: &str) -> bool {
    let mut characters = name.chars();
    let Some(first) = characters.next() else {
        return false;
    };
    (first.is_ascii_alphabetic() || first == '_')
        && characters.all(|character| {
            character.is_ascii_alphanumeric() || character == '_' || character == '-'
        })
}
