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

/// Kit manifests are provider-authored documents measured in kilobytes. This
/// limit is far above any real descriptor while still refusing multi-megabyte
/// YAML before `serde_yaml_ng` can materialize it.
const MAX_DESCRIPTOR_BYTES: usize = 256 * 1024;

/// Anchors and aliases are rare in kit manifests. A low cap stops flat alias
/// fan-out, which `serde_yaml_ng` expands into an unbounded `Value` tree even
/// though the source text is small.
const MAX_ALIASES: usize = 100;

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
        check_limits(text)?;
        serde_yaml_ng::from_str(text).map_err(|e| e.to_string())
    }
}

fn check_limits(text: &str) -> Result<(), String> {
    if text.len() > MAX_DESCRIPTOR_BYTES {
        return Err(format!(
            "kit descriptor is {} bytes; the limit is {MAX_DESCRIPTOR_BYTES} bytes",
            text.len()
        ));
    }
    let aliases = alias_tokens(text);
    if aliases > MAX_ALIASES {
        return Err(format!(
            "kit descriptor contains {aliases} YAML aliases; the limit is {MAX_ALIASES}"
        ));
    }
    Ok(())
}

enum BlockScalar {
    /// The header was seen; the first content line fixes the indentation.
    Pending(usize),
    /// Lines at least this indented are scalar content, not YAML tokens.
    Content(usize),
}

/// Count YAML alias tokens without parsing. Aliases inside quoted scalars,
/// block scalars, and comments are ignored so ordinary prose and scripts keep
/// working; only `*name` in a node position counts.
fn alias_tokens(text: &str) -> usize {
    let mut count = 0;
    let mut in_single = false;
    let mut in_double = false;
    let mut block: Option<BlockScalar> = None;
    let mut previous_significant: Option<char> = None;

    for raw in text.split('\n') {
        let line = raw.strip_suffix('\r').unwrap_or(raw);
        let indent = line.len() - line.trim_start_matches(' ').len();
        match block {
            Some(BlockScalar::Content(content_indent)) => {
                if line.trim().is_empty() {
                    continue;
                }
                if indent >= content_indent {
                    continue;
                }
                block = None;
            }
            Some(BlockScalar::Pending(parent_indent)) => {
                if line.trim().is_empty() {
                    continue;
                }
                if indent > parent_indent {
                    block = Some(BlockScalar::Content(indent));
                    continue;
                }
                block = None;
            }
            None => {}
        }

        if !in_single && !in_double {
            previous_significant = None;
        }
        let mut chars = line.char_indices().peekable();
        while let Some((index, ch)) = chars.next() {
            let next = chars.peek().map(|(_, next)| *next);
            if in_double {
                if ch == '\\' {
                    chars.next();
                } else if ch == '"' {
                    in_double = false;
                    previous_significant = Some(ch);
                }
                continue;
            }
            if in_single {
                if ch == '\'' {
                    if next == Some('\'') {
                        chars.next();
                    } else {
                        in_single = false;
                        previous_significant = Some(ch);
                    }
                }
                continue;
            }
            match ch {
                '"' => {
                    in_double = true;
                    previous_significant = Some(ch);
                }
                '\'' => {
                    in_single = true;
                    previous_significant = Some(ch);
                }
                '#' if index == 0
                    || line[..index]
                        .chars()
                        .next_back()
                        .is_some_and(char::is_whitespace) =>
                {
                    break;
                }
                '*' if alias_can_start(previous_significant)
                    && next.is_some_and(|next| !next.is_whitespace()) =>
                {
                    count += 1;
                    previous_significant = Some(ch);
                }
                '|' | '>' if block_indicator(line, index, previous_significant) => {
                    block = Some(BlockScalar::Pending(indent));
                    break;
                }
                _ => {
                    if !ch.is_whitespace() {
                        previous_significant = Some(ch);
                    }
                }
            }
        }
    }
    count
}

fn alias_can_start(previous: Option<char>) -> bool {
    matches!(previous, None | Some(':' | '-' | '?' | '[' | '{' | ','))
}

fn block_indicator(line: &str, index: usize, previous: Option<char>) -> bool {
    if !matches!(previous, None | Some(':' | '-' | '?')) {
        return false;
    }
    let rest = line[index + 1..]
        .trim_start_matches(['0', '1', '2', '3', '4', '5', '6', '7', '8', '9', '+', '-']);
    rest.is_empty()
        || rest
            .chars()
            .next()
            .is_some_and(|next| next.is_whitespace() || next == '#')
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
    use super::{Descriptor, MAX_ALIASES, MAX_DESCRIPTOR_BYTES, SchemaVersion, comment_descriptor};

    fn alias_fan_out(aliases: usize) -> String {
        let mut text = String::from("schemaVersion: '3'\nkind: mixin\nargs:\n  a: &a [");
        for index in 0..1000 {
            if index > 0 {
                text.push(',');
            }
            text.push('x');
        }
        text.push_str("]\n");
        for index in 0..aliases {
            text.push_str(&format!("  k{index}: *a\n"));
        }
        text
    }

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
    fn rejects_flat_alias_fan_out_before_expanding_it() {
        let text = alias_fan_out(20_000);
        assert!(text.len() < MAX_DESCRIPTOR_BYTES);

        let started = std::time::Instant::now();
        let error = Descriptor::parse(&text).unwrap_err();
        let elapsed = started.elapsed();

        assert!(error.contains("aliases"), "{error}");
        assert!(
            elapsed < std::time::Duration::from_secs(2),
            "alias guard took {elapsed:?}"
        );
    }

    #[test]
    fn alias_limit_is_exact() {
        assert!(Descriptor::parse(&alias_fan_out(MAX_ALIASES)).is_ok());
        let error = Descriptor::parse(&alias_fan_out(MAX_ALIASES + 1)).unwrap_err();
        assert!(error.contains("aliases"), "{error}");
    }

    #[test]
    fn ordinary_anchors_and_aliases_still_parse() {
        let descriptor = Descriptor::parse(
            "schemaVersion: '3'\nkind: mixin\nargs:\n  base: &base {description: Shared, required: true}\n  copy: *base\n",
        )
        .unwrap();
        assert_eq!(descriptor.args.len(), 2);
        let copy = &descriptor.args["copy"];
        assert_eq!(copy.description.as_deref(), Some("Shared"));
        assert_eq!(copy.required, Some(true));
    }

    #[test]
    fn asterisks_in_quoted_and_block_scalars_are_not_aliases() {
        let block: String = (0..200).map(|_| "  * item\n").collect();
        let quoted = "*".repeat(200);
        let text = format!(
            "schemaVersion: '3'\nkind: mixin\ndescription: |\n{block}args:\n  glob:\n    description: '{quoted}'\n    default: \"{quoted}\"\n"
        );
        let descriptor = Descriptor::parse(&text).unwrap();
        let glob = &descriptor.args["glob"];
        assert_eq!(glob.description.as_deref(), Some(quoted.as_str()));
        assert_eq!(glob.default.as_deref(), Some(quoted.as_str()));
    }

    #[test]
    fn descriptor_size_limit_is_exact() {
        let prefix = "name: padded\n#";
        let at_limit = format!(
            "{prefix}{}",
            "a".repeat(MAX_DESCRIPTOR_BYTES - prefix.len())
        );
        assert_eq!(at_limit.len(), MAX_DESCRIPTOR_BYTES);
        assert!(Descriptor::parse(&at_limit).is_ok());

        let error = Descriptor::parse(&format!("{at_limit}a")).unwrap_err();
        assert!(error.contains("bytes"), "{error}");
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
