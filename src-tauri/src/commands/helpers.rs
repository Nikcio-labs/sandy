//! Plumbing shared by every command handler: keeping blocking work off the
//! async runtime and logging each command's outcome in one place.

use std::future::Future;
use std::path::PathBuf;

use tauri::Manager;

use crate::logging;

/// Log every Tauri command outcome (command name, ok/error, and the error
/// text on failure). Successes carry no detail; the domain loggers already
/// recorded the underlying CLI/HTTP work.
pub(super) async fn logged<T, E>(
    command: &'static str,
    work: impl Future<Output = Result<T, E>>,
) -> Result<T, E>
where
    E: std::fmt::Display,
{
    let result = work.await;
    logging::command_call(command, &result);
    result
}

pub(super) async fn blocking<T: Send + 'static>(
    work: impl FnOnce() -> Result<T, String> + Send + 'static,
) -> Result<T, String> {
    tauri::async_runtime::spawn_blocking(work)
        .await
        .map_err(|error| error.to_string())?
}

pub(super) fn data_dir(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    app.path().app_data_dir().map_err(|error| error.to_string())
}
