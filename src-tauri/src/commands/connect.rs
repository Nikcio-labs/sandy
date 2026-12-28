//! Connect: opening a terminal into a sandbox and reading its connection details.

use crate::sbx;

use super::helpers::{blocking, logged};

#[tauri::command]
pub(super) async fn open_vscode(app: tauri::AppHandle, name: String) -> Result<(), String> {
    logged(
        "open_vscode",
        blocking(move || crate::desktop::open_vscode(&app, &name)),
    )
    .await
}

#[tauri::command]
pub(super) async fn open_terminal(name: String) -> Result<(), String> {
    logged("open_terminal", async move {
        blocking(move || sbx::open_terminal(&name)).await
    })
    .await
}

#[tauri::command]
pub(super) async fn connection_info(name: String) -> Result<sbx::ConnectionInfo, String> {
    logged("connection_info", async move {
        blocking(move || sbx::connection_info(&name)).await
    })
    .await
}
