//! Dashboard: listing local sandboxes and controlling their lifecycle.

use crate::sbx;

use super::helpers::{blocking, logged};

#[tauri::command]
pub(super) async fn sandboxes() -> Result<Vec<sbx::SandboxInfo>, String> {
    logged(
        "sandboxes",
        async move { blocking(sbx::list_sandboxes).await },
    )
    .await
}

#[tauri::command]
pub(super) async fn start_sandbox(name: String) -> Result<String, String> {
    logged("start_sandbox", async move {
        blocking(move || sbx::start_sandbox(&name)).await
    })
    .await
}

#[tauri::command]
pub(super) async fn stop_sandbox(name: String) -> Result<String, String> {
    logged("stop_sandbox", async move {
        blocking(move || sbx::stop_sandbox(&name)).await
    })
    .await
}

#[tauri::command]
pub(super) async fn restart_sandbox(name: String) -> Result<String, String> {
    logged("restart_sandbox", async move {
        blocking(move || sbx::restart_sandbox(&name)).await
    })
    .await
}

#[tauri::command]
pub(super) async fn remove_sandbox(name: String) -> Result<String, String> {
    logged("remove_sandbox", async move {
        blocking(move || sbx::remove_sandbox(&name)).await
    })
    .await
}
