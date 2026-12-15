//! Shared pre-parse and alias-expansion guards for YAML documents parsed with
//! `serde_yaml_ng` (libyaml).
//!
//! libyaml's scanner walks its simple-key stack for every token and grows that
//! stack with open flow collections (`{` / `[`), making deeply nested flow
//! documents quadratic in time. YAML anchors and aliases can also multiply a
//! small document into gigabytes of nodes or scalar text during typed
//! deserialization. Both kit descriptors and saved environment templates pass
//! through these checks before materializing a document.

use std::cell::Cell;
use std::fmt;

use serde::de::{
    self, DeserializeSeed, EnumAccess, IgnoredAny, MapAccess, SeqAccess, VariantAccess, Visitor,
};

/// Limits applied to one YAML document before typed deserialization.
#[derive(Debug, Clone, Copy)]
pub struct YamlLimits {
    /// Human-readable document kind used in error messages (e.g. "kit descriptor").
    pub label: &'static str,
    /// Maximum raw input length in bytes.
    pub max_bytes: usize,
    /// Optional cap on raw `*` bytes before alias expansion checks run.
    pub max_asterisks: Option<usize>,
    /// Maximum raw `{` and `[` bytes (counted everywhere, including quotes and
    /// comments, so a scanner mismatch cannot become a bypass).
    pub max_flow_openers: usize,
    /// Maximum expanded YAML nodes when aliases may be present.
    pub max_nodes: usize,
    /// Maximum expanded scalar bytes when aliases may be present.
    pub max_expanded_bytes: usize,
}

/// Validate raw text bounds and, if the document contains `*`, validate its
/// expanded node and scalar-byte budgets without retaining any parsed values.
pub fn check_yaml(text: &str, limits: &YamlLimits) -> Result<(), String> {
    check_text(text, limits)?;
    // Without an asterisk there can be no YAML alias, so ordinary documents
    // keep the single-parse path.
    if text.contains('*') {
        check_expanded_size(text, limits)?;
    }
    Ok(())
}

/// Validate raw input size, optional asterisk count, and flow-collection opener
/// count before handing `text` to libyaml.
pub fn check_text(text: &str, limits: &YamlLimits) -> Result<(), String> {
    if text.len() > limits.max_bytes {
        return Err(format!(
            "{} is {} bytes; the limit is {} bytes",
            limits.label,
            text.len(),
            limits.max_bytes
        ));
    }
    if let Some(max_asterisks) = limits.max_asterisks {
        let asterisks = text.bytes().filter(|byte| *byte == b'*').count();
        if asterisks > max_asterisks {
            return Err(format!(
                "{} contains {asterisks} '*' characters; the limit is {max_asterisks}",
                limits.label
            ));
        }
    }
    let flow_openers = text
        .bytes()
        .filter(|byte| matches!(byte, b'{' | b'['))
        .count();
    if flow_openers > limits.max_flow_openers {
        return Err(format!(
            "{} contains {flow_openers} flow-collection openers ('{{' or '['); the limit is {}",
            limits.label, limits.max_flow_openers
        ));
    }
    Ok(())
}

/// Stream-deserialize `text` into a discarding visitor that counts expanded
/// YAML nodes and scalar bytes, aborting as soon as either cap is crossed.
pub fn check_expanded_size(text: &str, limits: &YamlLimits) -> Result<(), String> {
    let remaining = Cell::new(limits.max_nodes);
    let bytes = Cell::new(0);
    let exceeded = Cell::new(None);
    let deserializer = serde_yaml_ng::Deserializer::from_str(text);
    let result = NodeBudget {
        limits,
        remaining: &remaining,
        bytes: &bytes,
        exceeded: &exceeded,
    }
    .deserialize(deserializer);
    match exceeded.get() {
        Some(BudgetExceeded::Nodes) => Err(format!(
            "{} expands to more than {} YAML nodes",
            limits.label, limits.max_nodes
        )),
        Some(BudgetExceeded::Bytes) => Err(format!(
            "{} expands to more than {} bytes of YAML scalars",
            limits.label, limits.max_expanded_bytes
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
    limits: &'a YamlLimits,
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
            limits: self.limits,
            remaining: self.remaining,
            bytes: self.bytes,
            exceeded: self.exceeded,
        })
    }
}

struct NodeVisitor<'a> {
    limits: &'a YamlLimits,
    remaining: &'a Cell<usize>,
    bytes: &'a Cell<usize>,
    exceeded: &'a Cell<Option<BudgetExceeded>>,
}

impl<'a> NodeVisitor<'a> {
    fn count<E: de::Error>(&self) -> Result<(), E> {
        if self.remaining.get() == 0 {
            self.exceeded.set(Some(BudgetExceeded::Nodes));
            return Err(E::custom("YAML document expands to too many nodes"));
        }
        self.remaining.set(self.remaining.get() - 1);
        Ok(())
    }

    fn add_bytes<E: de::Error>(&self, bytes: usize) -> Result<(), E> {
        let total = self.bytes.get().saturating_add(bytes);
        if total > self.limits.max_expanded_bytes {
            self.exceeded.set(Some(BudgetExceeded::Bytes));
            return Err(E::custom("YAML document expands to too many scalar bytes"));
        }
        self.bytes.set(total);
        self.count()
    }

    fn child(&self) -> NodeBudget<'a> {
        NodeBudget {
            limits: self.limits,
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
