//! Wire shapes of the GitHub REST responses used by discovery.
//!
//! Fields GitHub may omit stay optional rather than failing a whole response:
//! discovery treats a missing tag name or commit SHA as an entry to skip.

use serde::Deserialize;

#[derive(Debug, Clone, Default, Deserialize, PartialEq, Eq)]
pub struct Tag {
    pub name: Option<String>,
    pub commit: Option<Commit>,
}

#[derive(Debug, Clone, Default, Deserialize, PartialEq, Eq)]
pub struct Commit {
    pub sha: Option<String>,
}

#[derive(Debug, Clone, Default, Deserialize, PartialEq, Eq)]
pub struct Repository {
    pub default_branch: Option<String>,
}

#[derive(Debug, Clone, Default, Deserialize, PartialEq, Eq)]
pub struct Tree {
    pub tree: Option<Vec<TreeEntry>>,
    #[serde(default)]
    pub truncated: bool,
}

#[derive(Debug, Clone, Default, Deserialize, PartialEq, Eq)]
pub struct TreeEntry {
    #[serde(rename = "type", default)]
    pub kind: String,
    pub path: Option<String>,
}
