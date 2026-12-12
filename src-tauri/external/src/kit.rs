//! Wire shapes and text extraction for sbx kit descriptors.
//!
//! Descriptors are provider-authored YAML. Optional fields are read through
//! their wire types and stay optional here: a malformed `args` block or a
//! non-string description must not make an otherwise usable descriptor fail.
//! Version support, kind classification, defaults, and the conversion into
//! Sandy's catalog model belong to the application.

use std::collections::BTreeMap;

use serde::Deserialize;
use serde_json::Value;

/// A parsed kit descriptor YAML document.
#[derive(Debug, Clone, Default, Deserialize, PartialEq, Eq)]
#[serde(from = "Value")]
pub struct Descriptor {
    pub schema_version: Option<SchemaVersion>,
    pub kind: Option<String>,
    pub name: Option<String>,
    pub description: Option<String>,
    pub display_name: Option<String>,
    pub requires: Option<Requirements>,
    pub args: BTreeMap<String, Argument>,
}

impl Descriptor {
    /// Parse a descriptor document. A syntax error is returned as text so the
    /// caller can decide whether the file looked like a kit at all.
    pub fn parse(text: &str) -> Result<Self, String> {
        serde_yaml_ng::from_str(text).map_err(|e| e.to_string())
    }
}

impl From<Value> for Descriptor {
    fn from(value: Value) -> Self {
        Self {
            schema_version: SchemaVersion::from_value(&value),
            kind: string(&value, "kind"),
            name: string(&value, "name"),
            description: string(&value, "description"),
            display_name: string(&value, "displayName"),
            requires: value
                .get("requires")
                .and_then(Value::as_object)
                .map(|requires| Requirements {
                    agent: requires
                        .get("agent")
                        .and_then(Value::as_str)
                        .map(String::from),
                }),
            args: value
                .get("args")
                .and_then(Value::as_object)
                .map(|args| {
                    args.iter()
                        .map(|(name, argument)| (name.clone(), Argument::from_value(argument)))
                        .collect()
                })
                .unwrap_or_default(),
        }
    }
}

/// `schemaVersion` as authored: YAML callers use either a quoted string or a
/// bare integer, and the application accepts both before validating support.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum SchemaVersion {
    Text(String),
    Number(u64),
}

impl SchemaVersion {
    fn from_value(value: &Value) -> Option<Self> {
        match value.get("schemaVersion")? {
            Value::String(text) => Some(Self::Text(text.clone())),
            value => value.as_u64().map(Self::Number),
        }
    }
}

#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct Requirements {
    pub agent: Option<String>,
}

#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct Argument {
    pub description: Option<String>,
    pub required: Option<bool>,
    pub default: Option<String>,
    /// String entries of `enum`; other entries and non-array values are ignored.
    pub choices: Vec<String>,
}

impl Argument {
    fn from_value(value: &Value) -> Self {
        Self {
            description: string(value, "description"),
            required: value.get("required").and_then(Value::as_bool),
            default: string(value, "default"),
            choices: value
                .get("enum")
                .and_then(Value::as_array)
                .map(|choices| {
                    choices
                        .iter()
                        .filter_map(Value::as_str)
                        .map(String::from)
                        .collect()
                })
                .unwrap_or_default(),
        }
    }
}

fn string(value: &Value, field: &str) -> Option<String> {
    value.get(field).and_then(Value::as_str).map(String::from)
}

/// The YAML embedded in a Dockerfile-style `# kit:` comment block, if present.
pub fn comment_descriptor(text: &str) -> Option<String> {
    let mut in_block = false;
    let mut lines = Vec::new();
    for line in text.lines() {
        if line.trim() == "# kit:" {
            in_block = true;
            continue;
        }
        if in_block {
            if let Some(line) = line.strip_prefix("#   ") {
                lines.push(line);
            } else if line.trim() == "#" {
                lines.push("");
            } else {
                break;
            }
        }
    }
    in_block.then(|| lines.join("\n"))
}

#[cfg(test)]
#[allow(clippy::unwrap_used, clippy::expect_used, clippy::panic)]
mod tests {
    use super::{Descriptor, SchemaVersion, comment_descriptor};

    #[test]
    fn parses_v2_numeric_and_quoted_versions() {
        let numeric = Descriptor::parse("schemaVersion: 2\nkind: mixin\n").unwrap();
        assert_eq!(numeric.schema_version, Some(SchemaVersion::Number(2)));
        let quoted = Descriptor::parse("schemaVersion: '3'\nkind: workload\n").unwrap();
        assert_eq!(quoted.schema_version, Some(SchemaVersion::Text("3".into())));
    }

    #[test]
    fn keeps_authored_optional_fields_and_nesting() {
        let descriptor = Descriptor::parse(
            "schemaVersion: '3'\nkind: workload\ndisplayName: Friendly\nrequires: {agent: claude}\nargs:\n  channel:\n    description: Release channel\n    required: true\n    default: stable\n    enum: [stable, beta, 3]\n",
        )
        .unwrap();
        assert_eq!(descriptor.display_name.as_deref(), Some("Friendly"));
        assert_eq!(
            descriptor
                .requires
                .as_ref()
                .and_then(|r| r.agent.as_deref()),
            Some("claude")
        );
        let argument = &descriptor.args["channel"];
        assert_eq!(argument.description.as_deref(), Some("Release channel"));
        assert_eq!(argument.required, Some(true));
        assert_eq!(argument.default.as_deref(), Some("stable"));
        assert_eq!(argument.choices, ["stable", "beta"]);
    }

    #[test]
    fn malformed_optional_data_degrades_without_failing_the_descriptor() {
        let descriptor = Descriptor::parse(
            "schemaVersion: '3'\nkind: 7\nname: [not, text]\ndescription: 42\nrequires: []\nargs:\n  first: not-a-map\n  second: {description: 1, required: yes, default: [x], enum: nope}\n",
        )
        .unwrap();
        assert_eq!(descriptor.kind, None);
        assert_eq!(descriptor.name, None);
        assert_eq!(descriptor.description, None);
        assert!(descriptor.requires.is_none());
        assert_eq!(descriptor.args.len(), 2);
        assert_eq!(descriptor.args["first"], Default::default());
        assert_eq!(descriptor.args["second"], Default::default());
    }

    #[test]
    fn unsupported_and_missing_versions_remain_for_the_caller() {
        let unsupported = Descriptor::parse("schemaVersion: 1\nkind: mixin\n").unwrap();
        assert_eq!(unsupported.schema_version, Some(SchemaVersion::Number(1)));
        let missing = Descriptor::parse("name: ordinary\n").unwrap();
        assert_eq!(missing.schema_version, None);
        assert_eq!(missing.kind, None);
        assert_eq!(missing.name.as_deref(), Some("ordinary"));
    }

    #[test]
    fn malformed_yaml_is_an_error_but_ordinary_yaml_is_not() {
        assert!(Descriptor::parse("schemaVersion: [\n").is_err());
        let ordinary = Descriptor::parse("steps:\n  - run: build\n").unwrap();
        assert_eq!(ordinary, Descriptor::default());
    }

    #[test]
    fn comment_block_extraction_stops_at_the_first_other_line() {
        let text = "# syntax=docker/dockerfile:1\n# kit:\n#   schemaVersion: '2'\n#   kind: mixin\n#\n#   name: tool\nFROM scratch\n# kit:\n#   ignored: true\n";
        assert_eq!(
            comment_descriptor(text).as_deref(),
            Some("schemaVersion: '2'\nkind: mixin\n\nname: tool")
        );
        assert_eq!(comment_descriptor("FROM scratch\n"), None);
    }
}
