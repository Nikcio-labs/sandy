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
