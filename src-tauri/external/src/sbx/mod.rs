//! Generic client for the `sbx` CLI (Docker Sandboxes).
//!
//! The modules keep the reusable pieces free of Sandy's application policy:
//!
//! - [`cli`]: locating the executable, constructing commands, and running them
//! - [`commands`]: the argument list for each `sbx` invocation Sandy uses
//! - [`mcp`]: running and parsing the MCP registration commands
//! - [`terminal`]: native terminal selection, launching, and platform quoting
//! - [`wire`]: JSON payloads printed by `sbx`, without domain defaults
//!
//! Validation, logging and redaction, workflows, and conversions into Sandy's own types stay in the application.

pub mod cli;
pub mod commands;
pub mod console;
pub mod mcp;
pub mod ssh;
pub mod terminal;
pub mod wire;

pub use cli::{Captured, Error};
pub use commands::CommandLine;
