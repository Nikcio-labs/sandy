//! The provider catalog data model: providers, kit options, and the catalog
//! returned by discovery.

use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct Provider {
    pub id: String,
    pub label: String,
    pub kind: String,
    pub repository: String,
    #[serde(default)]
    pub reference: String,
    pub enabled: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct KitArgument {
    pub name: String,
    pub description: String,
    pub required: bool,
    pub default: Option<String>,
    pub choices: Vec<String>,
    /// Provider-declared RE2 expression the resolved value must match. Older
    /// template records predate the field.
    #[serde(default)]
    pub pattern: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct KitOption {
    pub id: String,
    pub name: String,
    /// Provider-declared label for mixins, shown instead of the kit name.
    /// The name stays authoritative for identity and generated template files.
    #[serde(default)]
    pub display_name: Option<String>,
    pub description: String,
    pub source: String,
    pub schema_version: u8,
    pub kind: String,
    pub provider_id: String,
    pub required_agent: Option<String>,
    /// The GitHub tag or configured provider reference the pinned source
    /// commit was resolved from. `None` for built-in shortcuts and when an
    /// unconfigured provider could only fall back to its default branch, so
    /// callers never mistake an unknown version for a resolved one.
    #[serde(default)]
    pub reference: Option<String>,
    #[serde(default)]
    pub arguments: Vec<KitArgument>,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
pub struct Catalog {
    pub kits: Vec<KitOption>,
    pub warnings: Vec<String>,
}

/// A real catalog holds a few dozen kits whose metadata is measured in
/// kilobytes. The per-descriptor limits still allow a repository or folder to
/// list the same expanding descriptor hundreds of times, so discovery also caps
/// the metadata one provider may retain: 4 MiB. The first kit is always admitted
/// so a descriptor that passed its own limits is never hidden by the cap.
pub(super) const PROVIDER_METADATA_BUDGET: usize = 4 * 1024 * 1024;

/// Provider caps bound one source, but every enabled source is cached and sent
/// to the webview together, so the assembled catalog gets a cap of its own.
pub(super) const CATALOG_METADATA_BUDGET: usize = 8 * 1024 * 1024;

impl KitOption {
    /// The bytes this kit adds to the served and cached catalog, measured from
    /// its serialized form. A hand-written field sum is one forgotten field away
    /// from letting a descriptor through unbounded, whereas `Serialize` covers
    /// every field a payload actually carries, including empty `enum` choices
    /// that alias expansion can multiply.
    pub(super) fn retained_bytes(&self) -> usize {
        // Every field is a string, number, boolean, or a vector of them, so a
        // failure here is a bug: count the kit as unbounded rather than free so
        // an unmeasurable one can never slip under the cap.
        serde_json::to_vec(self).map_or(usize::MAX, |json| json.len())
    }
}

/// Tracks retained kit metadata against an aggregate cap.
pub(super) struct MetadataBudget {
    limit: usize,
    retained: usize,
    admitted: usize,
}

impl MetadataBudget {
    pub(super) fn new(limit: usize) -> Self {
        Self {
            limit,
            retained: 0,
            admitted: 0,
        }
    }

    /// Admits the first kit unconditionally, so a source is never emptied of a
    /// large descriptor that obeyed its own per-file limits.
    pub(super) fn admit(&mut self, kit: &KitOption) -> bool {
        let bytes = kit.retained_bytes();
        let total = self.retained.saturating_add(bytes);
        if self.admitted > 0 && total > self.limit {
            return false;
        }
        self.retained = total;
        self.admitted += 1;
        true
    }

    /// Releases a kit admitted earlier, so a replaced descriptor stops counting.
    pub(super) fn forget(&mut self, kit: &KitOption) {
        self.retained = self.retained.saturating_sub(kit.retained_bytes());
        self.admitted = self.admitted.saturating_sub(1);
    }
}
