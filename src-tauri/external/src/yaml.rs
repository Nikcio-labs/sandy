//! Pre-parse bounds for YAML authored outside the app.
//!
//! `serde_yaml_ng` buffers a whole document as events and resolves an alias by
//! replaying the anchored events, so the parser's cost is paid before a typed
//! deserializer can reject a single value. libyaml's scanner walks its
//! simple-key stack for every token, so its cost grows with both the input
//! length and the flow-collection depth kept open, and aliases can replay a
//! large anchored subtree many times. Callers therefore bound the text's
//! shape and its expanded size before handing it to the parser.

use std::cell::Cell;
use std::fmt;

use serde::de::{
    self, DeserializeSeed, EnumAccess, IgnoredAny, MapAccess, SeqAccess, VariantAccess, Visitor,
};

/// Input-level limits applied before any YAML parser runs.
pub struct Limits {
    pub bytes: usize,
    pub flow_openers: usize,
    /// Upper bound on `bytes * flow_openers`. libyaml's scanner walks its
    /// flow-level stack for every token, so its cost grows with the input
    /// length as well as the nesting depth; a count alone does not bound the
    /// work when a large file keeps many collections open.
    pub flow_work: usize,
}

/// Rejects a document whose size, flow-collection openers, or flow-nesting
/// work exceed `limits`.
///
/// Every `[` and `{` byte is counted, including ones inside quoted scalars,
/// comments, and block scalars, and closers are ignored. A flow collection can
/// span lines and a closer hidden in a scalar cannot cancel a real opener, so
/// the opener count is a strict upper bound on the flow depth libyaml builds.
/// Multiplying that bound by the input length bounds the scanner's
/// depth-per-token work.
pub fn check_text(text: &str, limits: &Limits) -> Result<(), String> {
    if text.len() > limits.bytes {
        return Err(format!(
            "is {} bytes; the limit is {} bytes",
            text.len(),
            limits.bytes
        ));
    }
    let flow_openers = text
        .bytes()
        .filter(|byte| matches!(byte, b'{' | b'['))
        .count();
    if flow_openers > limits.flow_openers {
        return Err(format!(
            "contains {flow_openers} flow-collection openers ('{{' or '['); the limit is {}",
            limits.flow_openers
        ));
    }
    if flow_openers > 0 && text.len().saturating_mul(flow_openers) > limits.flow_work {
        return Err(format!(
            "contains {flow_openers} flow-collection openers across {} bytes; the flow nesting is too large to parse",
            text.len()
        ));
    }
    Ok(())
}

/// Rejects a document whose aliases expand past `max_nodes` values or
/// `max_scalar_bytes` of scalar text.
///
/// Alias syntax needs a `*`, so callers skip this pass for documents without
/// one: it is a second full parse, and only alias expansion can grow a
/// document beyond its own input size.
pub fn check_expanded_size(
    text: &str,
    max_nodes: usize,
    max_scalar_bytes: usize,
) -> Result<(), String> {
    let remaining = Cell::new(max_nodes);
    let bytes = Cell::new(0);
    let exceeded = Cell::new(None);
    let deserializer = serde_yaml_ng::Deserializer::from_str(text);
    let result = Budget {
        remaining: &remaining,
        bytes: &bytes,
        max_scalar_bytes,
        exceeded: &exceeded,
    }
    .deserialize(deserializer);
    match exceeded.get() {
        Some(BudgetExceeded::Nodes) => Err(format!("expands to more than {max_nodes} YAML nodes")),
        Some(BudgetExceeded::ScalarBytes) => Err(format!(
            "expands to more than {max_scalar_bytes} bytes of YAML scalars"
        )),
        None => result.map_err(|error| error.to_string()),
    }
}

#[derive(Clone, Copy)]
enum BudgetExceeded {
    Nodes,
    ScalarBytes,
}

struct Budget<'a> {
    remaining: &'a Cell<usize>,
    bytes: &'a Cell<usize>,
    max_scalar_bytes: usize,
    exceeded: &'a Cell<Option<BudgetExceeded>>,
}

impl<'de> DeserializeSeed<'de> for Budget<'_> {
    type Value = ();

    fn deserialize<D>(self, deserializer: D) -> Result<(), D::Error>
    where
        D: de::Deserializer<'de>,
    {
        deserializer.deserialize_any(ValueVisitor {
            remaining: self.remaining,
            bytes: self.bytes,
            max_scalar_bytes: self.max_scalar_bytes,
            exceeded: self.exceeded,
        })
    }
}

struct ValueVisitor<'a> {
    remaining: &'a Cell<usize>,
    bytes: &'a Cell<usize>,
    max_scalar_bytes: usize,
    exceeded: &'a Cell<Option<BudgetExceeded>>,
}

impl<'a> ValueVisitor<'a> {
    fn count<E: de::Error>(&self) -> Result<(), E> {
        if self.remaining.get() == 0 {
            self.exceeded.set(Some(BudgetExceeded::Nodes));
            return Err(E::custom("document expands to too many YAML nodes"));
        }
        self.remaining.set(self.remaining.get() - 1);
        Ok(())
    }

    fn add_bytes<E: de::Error>(&self, bytes: usize) -> Result<(), E> {
        let total = self.bytes.get().saturating_add(bytes);
        if total > self.max_scalar_bytes {
            self.exceeded.set(Some(BudgetExceeded::ScalarBytes));
            return Err(E::custom("document expands to too many YAML bytes"));
        }
        self.bytes.set(total);
        self.count()
    }

    fn child(&self) -> Budget<'a> {
        Budget {
            remaining: self.remaining,
            bytes: self.bytes,
            max_scalar_bytes: self.max_scalar_bytes,
            exceeded: self.exceeded,
        }
    }
}

impl<'de> Visitor<'de> for ValueVisitor<'_> {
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
