//! Wire shapes and text extraction for sbx kit descriptors.
//!
//! Descriptors are provider-authored YAML. Optional fields are read through
//! their wire types and stay optional here: a malformed `args` block or a
//! non-string description must not make an otherwise usable descriptor fail.
//! Version support, kind classification, defaults, and the conversion into
//! Sandy's catalog model belong to the application.

use std::cell::Cell;
use std::collections::BTreeMap;
use std::fmt;

use serde::Deserialize;
use serde::de::{
    self, DeserializeSeed, EnumAccess, IgnoredAny, MapAccess, SeqAccess, VariantAccess, Visitor,
};
use serde_json::Value;

use crate::text::without_stream_bom;

/// Kit manifests are provider-authored documents measured in kilobytes. This
/// limit is far above any real descriptor while still refusing larger YAML
/// before `serde_yaml_ng` can materialize it.
const MAX_DESCRIPTOR_BYTES: usize = 128 * 1024;

/// Every `*` is counted, including false positives in quotes, block scalars,
/// and comments. A real alias must begin with `*`, so this is a strict upper
/// bound. Deciding context needs a real YAML parser, and a token-scanner bug
/// must not become a bypass. Ordinary descriptors use a few asterisks at most.
const MAX_ASTERISKS: usize = 32;

/// `{` and `[` are the only ways to nest YAML on one line, and the tokenizer is
/// quadratic in the flow-level depth it keeps for that line. Counting every
/// opener (quotes and comments included) keeps the worst case at
/// `MAX_FLOW_OPENERS²` scanner steps instead of letting 128 KiB ask for 26,000
/// levels. A real descriptor uses a handful for inline maps and `enum` lists;
/// 1,000 still leaves room for hundreds of them.
const MAX_FLOW_OPENERS: usize = 1_000;

/// Alias expansion can nest, so the asterisk bound alone is not a memory bound:
/// a few nested anchors can multiply a small leaf into gigabytes. Counting
/// expanded nodes without keeping them caps the real allocation and CPU work.
const MAX_YAML_NODES: usize = 100_000;

/// Node count alone does not bound bytes when the anchored leaf holds a large
/// string, so expanded scalar payloads get their own cap.
const MAX_EXPANDED_BYTES: usize = 8 * 1024 * 1024;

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
        let text = without_stream_bom(text);
        check_limits(text)?;
        // Without an asterisk there can be no alias, so ordinary descriptors
        // keep the single-parse path.
        if text.contains('*') {
            check_node_budget(text)?;
        }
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
    let asterisks = text.bytes().filter(|byte| *byte == b'*').count();
    if asterisks > MAX_ASTERISKS {
        return Err(format!(
            "kit descriptor contains {asterisks} '*' characters; the limit is {MAX_ASTERISKS}"
        ));
    }
    let flow_openers = text
        .bytes()
        .filter(|byte| matches!(byte, b'{' | b'['))
        .count();
    if flow_openers > MAX_FLOW_OPENERS {
        return Err(format!(
            "kit descriptor contains {flow_openers} flow-collection openers ('{{' or '['); the limit is {MAX_FLOW_OPENERS}"
        ));
    }
    Ok(())
}

fn check_node_budget(text: &str) -> Result<(), String> {
    let remaining = Cell::new(MAX_YAML_NODES);
    let bytes = Cell::new(0);
    let exceeded = Cell::new(None);
    let deserializer = serde_yaml_ng::Deserializer::from_str(text);
    let result = NodeBudget {
        remaining: &remaining,
        bytes: &bytes,
        exceeded: &exceeded,
    }
    .deserialize(deserializer);
    match exceeded.get() {
        Some(BudgetExceeded::Nodes) => Err(format!(
            "kit descriptor expands to more than {MAX_YAML_NODES} YAML nodes"
        )),
        Some(BudgetExceeded::Bytes) => Err(format!(
            "kit descriptor expands to more than {MAX_EXPANDED_BYTES} bytes of YAML scalars"
        )),
        None => result.map_err(|error| error.to_string()),
    }
}

#[derive(Clone, Copy)]
enum BudgetExceeded {
    Nodes,
    Bytes,
}

struct NodeBudget<'a> {
    remaining: &'a Cell<usize>,
    bytes: &'a Cell<usize>,
    exceeded: &'a Cell<Option<BudgetExceeded>>,
}

impl<'de> DeserializeSeed<'de> for NodeBudget<'_> {
    type Value = ();

    fn deserialize<D>(self, deserializer: D) -> Result<(), D::Error>
    where
        D: de::Deserializer<'de>,
    {
        deserializer.deserialize_any(NodeVisitor {
            remaining: self.remaining,
            bytes: self.bytes,
            exceeded: self.exceeded,
        })
    }
}

struct NodeVisitor<'a> {
    remaining: &'a Cell<usize>,
    bytes: &'a Cell<usize>,
    exceeded: &'a Cell<Option<BudgetExceeded>>,
}

impl<'a> NodeVisitor<'a> {
    fn count<E: de::Error>(&self) -> Result<(), E> {
        if self.remaining.get() == 0 {
            self.exceeded.set(Some(BudgetExceeded::Nodes));
            return Err(E::custom("kit descriptor expands to too many YAML nodes"));
        }
        self.remaining.set(self.remaining.get() - 1);
        Ok(())
    }

    fn add_bytes<E: de::Error>(&self, bytes: usize) -> Result<(), E> {
        let total = self.bytes.get().saturating_add(bytes);
        if total > MAX_EXPANDED_BYTES {
            self.exceeded.set(Some(BudgetExceeded::Bytes));
            return Err(E::custom("kit descriptor expands to too many YAML bytes"));
        }
        self.bytes.set(total);
        self.count()
    }

    fn child(&self) -> NodeBudget<'a> {
        NodeBudget {
            remaining: self.remaining,
            bytes: self.bytes,
            exceeded: self.exceeded,
        }
    }
}

impl<'de> Visitor<'de> for NodeVisitor<'_> {
    type Value = ();

    fn expecting(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
        formatter.write_str("any YAML value")
    }

    fn visit_bool<E: de::Error>(self, _: bool) -> Result<(), E> {
        self.count()
    }

    fn visit_i64<E: de::Error>(self, _: i64) -> Result<(), E> {
        self.count()
    }

    fn visit_u64<E: de::Error>(self, _: u64) -> Result<(), E> {
        self.count()
    }

    fn visit_f64<E: de::Error>(self, _: f64) -> Result<(), E> {
        self.count()
    }

    fn visit_str<E: de::Error>(self, value: &str) -> Result<(), E> {
        self.add_bytes(value.len())
    }

    fn visit_string<E: de::Error>(self, value: String) -> Result<(), E> {
        self.add_bytes(value.len())
    }

    fn visit_bytes<E: de::Error>(self, value: &[u8]) -> Result<(), E> {
        self.add_bytes(value.len())
    }

    fn visit_byte_buf<E: de::Error>(self, value: Vec<u8>) -> Result<(), E> {
        self.add_bytes(value.len())
    }

    fn visit_unit<E: de::Error>(self) -> Result<(), E> {
        self.count()
    }

    fn visit_none<E: de::Error>(self) -> Result<(), E> {
        self.count()
    }

    fn visit_some<D: de::Deserializer<'de>>(self, deserializer: D) -> Result<(), D::Error> {
        deserializer.deserialize_any(self)
    }

    fn visit_seq<A: SeqAccess<'de>>(self, mut sequence: A) -> Result<(), A::Error> {
        self.count()?;
        while sequence.next_element_seed(self.child())?.is_some() {}
        Ok(())
    }

    fn visit_map<A: MapAccess<'de>>(self, mut mapping: A) -> Result<(), A::Error> {
        self.count()?;
        while mapping.next_key_seed(self.child())?.is_some() {
            mapping.next_value_seed(self.child())?;
        }
        Ok(())
    }

    fn visit_enum<A: EnumAccess<'de>>(self, data: A) -> Result<(), A::Error> {
        self.count()?;
        let (_, contents) = data.variant::<IgnoredAny>()?;
        contents.newtype_variant_seed(self.child())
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
    /// Go RE2 expression the whole value must match. The schema makes it
    /// exclusive with `enum`; a non-string value is treated as absent.
    pub pattern: Option<String>,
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
            pattern: string(value, "pattern"),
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
    for line in without_stream_bom(text).lines() {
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
    use super::{
        Descriptor, MAX_ASTERISKS, MAX_DESCRIPTOR_BYTES, MAX_FLOW_OPENERS, SchemaVersion,
        comment_descriptor,
    };

    /// Single-line nested flow mappings, the shape that makes libyaml's
    /// tokenizer quadratic.
    fn nested_flow_mappings(depth: usize) -> String {
        format!("{}{}", "{a: ".repeat(depth), "}".repeat(depth))
    }

    /// A descriptor whose arguments are inline flow mappings, one `{` each.
    fn inline_map_args(count: usize) -> String {
        let mut text = String::from("schemaVersion: '3'\nkind: mixin\nargs:\n");
        for index in 0..count {
            text.push_str(&format!("  a{index}: {{description: d}}\n"));
        }
        text
    }

    /// A compact flat fan-out that stays under the size limit even with 20,000
    /// aliases, so the asterisk guard is what must reject it.
    fn alias_fan_out(prefix: &str, aliases: usize) -> String {
        let mut text = format!("schemaVersion: '3'\nkind: mixin\n{prefix}args:\n  a: &a [");
        for index in 0..1000 {
            if index > 0 {
                text.push(',');
            }
            text.push('x');
        }
        text.push_str("]\n  bomb: [");
        for index in 0..aliases {
            if index > 0 {
                text.push(',');
            }
            text.push_str("*a");
        }
        text.push_str("]\n");
        text
    }

    fn nested_alias_bomb(levels: usize, branch: usize) -> String {
        let mut text = String::from("schemaVersion: '3'\nkind: mixin\nargs:\n  a0: &a0 [");
        for index in 0..1000 {
            if index > 0 {
                text.push(',');
            }
            text.push('x');
        }
        text.push_str("]\n");
        for level in 1..=levels {
            text.push_str(&format!("  a{level}: &a{level} ["));
            for index in 0..branch {
                if index > 0 {
                    text.push(',');
                }
                text.push_str(&format!("*a{}", level - 1));
            }
            text.push_str("]\n");
        }
        text.push_str(&format!("  bomb: *a{levels}\n"));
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
            "schemaVersion: '3'\nkind: workload\ndisplayName: Friendly\nrequires: {agent: claude}\nargs:\n  channel:\n    description: Release channel\n    required: true\n    default: stable\n    enum: [stable, beta, 3]\n  toolchain:\n    pattern: '^$|^(stable|nightly)$'\n",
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
        assert_eq!(
            descriptor.args["toolchain"].pattern.as_deref(),
            Some("^$|^(stable|nightly)$")
        );
    }

    #[test]
    fn malformed_optional_data_degrades_without_failing_the_descriptor() {
        let descriptor = Descriptor::parse(
            "schemaVersion: '3'\nkind: 7\nname: [not, text]\ndescription: 42\nrequires: []\nargs:\n  first: not-a-map\n  second: {description: 1, required: yes, default: [x], enum: nope, pattern: [x]}\n",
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
        let text = alias_fan_out("", 20_000);
        assert!(text.len() < MAX_DESCRIPTOR_BYTES, "{} bytes", text.len());

        let started = std::time::Instant::now();
        let error = Descriptor::parse(&text).unwrap_err();
        let elapsed = started.elapsed();

        assert!(error.contains("'*'"), "{error}");
        assert!(
            elapsed < std::time::Duration::from_secs(2),
            "alias guard took {elapsed:?}"
        );
    }

    #[test]
    fn rejects_nested_alias_expansion_before_expanding_it() {
        let text = nested_alias_bomb(9, 3);
        assert!(text.len() < MAX_DESCRIPTOR_BYTES);

        let started = std::time::Instant::now();
        let error = Descriptor::parse(&text).unwrap_err();
        let elapsed = started.elapsed();

        assert!(error.contains("nodes"), "{error}");
        assert!(
            elapsed < std::time::Duration::from_secs(2),
            "node budget took {elapsed:?}"
        );
    }

    #[test]
    fn rejects_expanded_scalar_bytes_before_expanding_them() {
        let mut text = format!(
            "schemaVersion: '3'\nkind: mixin\nargs:\n  a0: &a0 \"{}\"\n  a1: &a1 [",
            "x".repeat(70 * 1024)
        );
        for index in 0..15 {
            if index > 0 {
                text.push(',');
            }
            text.push_str("*a0");
        }
        text.push_str("]\n  bomb: [");
        for index in 0..16 {
            if index > 0 {
                text.push(',');
            }
            text.push_str("*a1");
        }
        text.push_str("]\n");
        assert!(text.len() < MAX_DESCRIPTOR_BYTES);

        let error = Descriptor::parse(&text).unwrap_err();
        assert!(error.contains("bytes"), "{error}");
    }

    #[test]
    fn counts_aliases_after_quotes_in_plain_scalars_and_anchored_block_scalars() {
        for prefix in [
            "description: don't panic\n",
            "description: 12\" records\n",
            "description: &d |\n  it's fine\n",
        ] {
            let text = alias_fan_out(prefix, 20_000);
            assert!(
                text.len() < MAX_DESCRIPTOR_BYTES,
                "{prefix:?} grew to {} bytes",
                text.len()
            );
            let started = std::time::Instant::now();
            let error = Descriptor::parse(&text).unwrap_err();
            assert!(error.contains("'*'"), "{prefix:?}: {error}");
            assert!(
                started.elapsed() < std::time::Duration::from_secs(2),
                "{prefix:?} bypassed the alias guard"
            );
        }
    }

    #[test]
    fn asterisk_limit_is_exact() {
        assert!(Descriptor::parse(&alias_fan_out("", MAX_ASTERISKS)).is_ok());
        let error = Descriptor::parse(&alias_fan_out("", MAX_ASTERISKS + 1)).unwrap_err();
        assert!(error.contains("'*'"), "{error}");
    }

    #[test]
    fn rejects_deep_single_line_flow_nesting_before_tokenizing_it() {
        let text = nested_flow_mappings(26_214);
        assert_eq!(text.len(), 131_070);
        assert!(text.len() <= MAX_DESCRIPTOR_BYTES);

        let started = std::time::Instant::now();
        let error = Descriptor::parse(&text).unwrap_err();
        let elapsed = started.elapsed();

        assert!(error.contains("flow-collection openers"), "{error}");
        assert!(
            elapsed < std::time::Duration::from_secs(2),
            "flow shape guard took {elapsed:?}"
        );
    }

    #[test]
    fn counts_flow_openers_inside_quotes_comments_and_block_scalars() {
        let openers = "{".repeat(MAX_FLOW_OPENERS + 1);
        for text in [
            format!("description: '{openers}'\n"),
            format!("description: \"{}\"\n", "[".repeat(MAX_FLOW_OPENERS + 1)),
            format!("description: |\n  {openers}\n"),
            format!("# {openers}\nname: tool\n"),
        ] {
            assert!(text.len() <= MAX_DESCRIPTOR_BYTES);
            let error = Descriptor::parse(&text).unwrap_err();
            assert!(error.contains("flow-collection openers"), "{error}");
        }
    }

    #[test]
    fn flow_opener_limit_is_exact() {
        let at_limit = inline_map_args(MAX_FLOW_OPENERS);
        let openers = at_limit
            .bytes()
            .filter(|byte| matches!(byte, b'{' | b'['))
            .count();
        assert_eq!(openers, MAX_FLOW_OPENERS);
        let descriptor = Descriptor::parse(&at_limit).unwrap();
        assert_eq!(descriptor.args.len(), MAX_FLOW_OPENERS);

        let error = Descriptor::parse(&inline_map_args(MAX_FLOW_OPENERS + 1)).unwrap_err();
        assert!(error.contains("flow-collection openers"), "{error}");
    }

    #[test]
    fn ordinary_flow_collections_still_parse() {
        let descriptor = Descriptor::parse(
            "schemaVersion: '3'\nkind: workload\nrequires: {agent: claude}\nargs:\n  channel:\n    enum: [stable, beta]\n  note:\n    description: 'Braces { and brackets [ are literal text'\n",
        )
        .unwrap();
        assert_eq!(
            descriptor
                .requires
                .as_ref()
                .and_then(|requires| requires.agent.as_deref()),
            Some("claude")
        );
        assert_eq!(descriptor.args["channel"].choices, ["stable", "beta"]);
        assert_eq!(
            descriptor.args["note"].description.as_deref(),
            Some("Braces { and brackets [ are literal text")
        );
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
    fn ordinary_asterisks_in_examples_still_parse() {
        let descriptor = Descriptor::parse(
            "schemaVersion: '3'\nkind: mixin\ndescription: |\n  Matches *.yaml and **/*.yml?\n  Not an alias: 2 * 3.\nargs:\n  glob:\n    description: 'Use *.yaml for manifests'\n    default: \"*.yml\"\n",
        )
        .unwrap();
        assert_eq!(descriptor.args["glob"].default.as_deref(), Some("*.yml"));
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

    #[test]
    fn parses_a_descriptor_prefixed_by_a_stream_bom() {
        let plain = Descriptor::parse(
            "schemaVersion: '3'\nkind: workload\nname: sbx-kit-probe\nrequires: {agent: claude}\nargs:\n  channel:\n    enum: [stable, beta]\n",
        )
        .unwrap();
        let with_bom = Descriptor::parse(
            "\u{feff}schemaVersion: '3'\nkind: workload\nname: sbx-kit-probe\nrequires: {agent: claude}\nargs:\n  channel:\n    enum: [stable, beta]\n",
        )
        .unwrap();
        assert_eq!(with_bom, plain);
        assert_eq!(with_bom.name.as_deref(), Some("sbx-kit-probe"));
        assert_eq!(with_bom.args["channel"].choices, ["stable", "beta"]);
    }

    #[test]
    fn comment_descriptor_finds_a_kit_block_after_a_stream_bom() {
        let text = "\u{feff}# kit:\n#   schemaVersion: '3'\n#   kind: mixin\n#   name: image-kit\nFROM scratch\n";
        let extracted = comment_descriptor(text).expect("block");
        assert_eq!(
            extracted,
            "schemaVersion: '3'\nkind: mixin\nname: image-kit"
        );
        assert_eq!(
            Descriptor::parse(&extracted).unwrap().name.as_deref(),
            Some("image-kit")
        );

        // Only the leading signature may precede the marker.
        assert_eq!(comment_descriptor("\u{feff}FROM scratch\n"), None);
        assert_eq!(
            comment_descriptor("FROM scratch\n\u{feff}# kit:\n#   kind: mixin\n"),
            None
        );
    }

    #[test]
    fn stream_bom_does_not_count_toward_the_descriptor_limits() {
        let prefix = "name: padded\n#";
        let at_limit = format!(
            "{prefix}{}",
            "a".repeat(MAX_DESCRIPTOR_BYTES - prefix.len())
        );
        assert_eq!(at_limit.len(), MAX_DESCRIPTOR_BYTES);
        assert!(Descriptor::parse(&format!("\u{feff}{at_limit}")).is_ok());
        let error = Descriptor::parse(&format!("\u{feff}{at_limit}a")).unwrap_err();
        assert!(error.contains("bytes"), "{error}");

        assert!(
            Descriptor::parse(&format!("\u{feff}{}", alias_fan_out("", MAX_ASTERISKS))).is_ok()
        );
        let error = Descriptor::parse(&format!("\u{feff}{}", alias_fan_out("", MAX_ASTERISKS + 1)))
            .unwrap_err();
        assert!(error.contains("'*'"), "{error}");

        assert!(
            Descriptor::parse(&format!("\u{feff}{}", inline_map_args(MAX_FLOW_OPENERS))).is_ok()
        );
        let error = Descriptor::parse(&format!(
            "\u{feff}{}",
            inline_map_args(MAX_FLOW_OPENERS + 1)
        ))
        .unwrap_err();
        assert!(error.contains("flow-collection openers"), "{error}");

        let error = Descriptor::parse(&format!("\u{feff}{}", nested_alias_bomb(9, 3))).unwrap_err();
        assert!(error.contains("nodes"), "{error}");
    }
}
