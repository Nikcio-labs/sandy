//! GitHub REST access for public sandbox-kit discovery.
//!
//! This module owns the HTTPS transport and the wire shapes of the GitHub
//! responses Sandy consumes. It deliberately contains no catalog policy:
//! provider validation, descriptor filtering, discovery caching, and mapping
//! into catalog types stay in Sandy.
//!
//! Verified public interfaces:
//! - GitHub /repos/{owner}/{repo}/tags and /git/trees/{commit}?recursive=1.
//! - Raw descriptor files from raw.githubusercontent.com.

mod client;
mod http;
mod types;

#[cfg(test)]
#[allow(clippy::unwrap_used, clippy::expect_used, clippy::panic)]
mod tests;

pub use client::{Github, git_source, source_repository};
pub use types::{Commit, Repository, Tag, Tree, TreeEntry};

/// Failure text is user-facing in Sandy's catalog warnings, so it names the
/// request URL whenever the transport produced the error.
pub type Result<T> = std::result::Result<T, String>;
