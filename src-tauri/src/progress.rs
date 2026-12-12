//! Launch progress reporting from the blocking `sbx` workers to the frontend.
//!
//! Tauri channels are the supported way to push data from commands while they
//! run. Phases tell the dialog which step is active; `Output` carries a raw
//! console line from `sbx env create` or the `sbx run` startup for the live log.

use serde::Serialize;

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(tag = "kind", rename_all = "snake_case")]
pub enum LaunchProgress {
    /// Preparing the environment file (before any CLI call).
    Preparing,
    /// Extending the kit source policy for a GitHub provider.
    Authorizing,
    /// `sbx env create` is running; console lines arrive as `Output`.
    Creating,
    /// `sbx run --detach` is starting the sandbox; console lines arrive as `Output`.
    Starting,
    /// The sandbox is created and started, or an existing sandbox resumed.
    Ready,
    /// One console line from `sbx env create` or `sbx run`.
    Output {
        #[serde(rename = "text")]
        line: String,
    },
}
