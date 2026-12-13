//! MCP gateway servers: the saved definitions and their per-sandbox
//! authorization and load state.

use crate::mcp;

use super::helpers::{blocking, data_dir, logged};

#[tauri::command]
pub(super) async fn mcp_servers() -> Result<Vec<mcp::Server>, String> {
    logged("mcp_servers", async move { blocking(mcp::list).await }).await
}

#[tauri::command]
pub(super) async fn inspect_mcp_server(name: String) -> Result<mcp::ServerDetails, String> {
    logged("inspect_mcp_server", async move {
        blocking(move || mcp::inspect_server(&name)).await
    })
    .await
}

#[tauri::command]
pub(super) async fn inspect_sandbox_mcp(sandbox: String) -> Result<mcp::SandboxMcp, String> {
    logged("inspect_sandbox_mcp", async move {
        blocking(move || mcp::inspect(&sandbox)).await
    })
    .await
}

#[tauri::command]
pub(super) async fn mcp_server_sandboxes(name: String) -> Result<mcp::ServerAttachments, String> {
    logged("mcp_server_sandboxes", async move {
        blocking(move || mcp::attachments(&name)).await
    })
    .await
}

#[tauri::command]
pub(super) async fn add_mcp_server(app: tauri::AppHandle, input: mcp::Input) -> Result<(), String> {
    logged("add_mcp_server", async move {
        let root = data_dir(&app)?;
        blocking(move || mcp::add(&root, input)).await
    })
    .await
}

#[tauri::command]
pub(super) async fn remove_mcp_server(app: tauri::AppHandle, name: String) -> Result<(), String> {
    logged("remove_mcp_server", async move {
        let root = data_dir(&app)?;
        blocking(move || mcp::remove(&root, &name)).await
    })
    .await
}

#[tauri::command]
pub(super) async fn authorize_mcp_server(name: String) -> Result<(), String> {
    logged("authorize_mcp_server", async move {
        blocking(move || mcp::authorize(&name)).await
    })
    .await
}

#[tauri::command]
pub(super) async fn load_mcp_server(name: String, sandbox: String) -> Result<(), String> {
    logged("load_mcp_server", async move {
        blocking(move || mcp::load(&name, &sandbox)).await
    })
    .await
}

#[tauri::command]
pub(super) async fn unload_mcp_server(name: String, sandbox: String) -> Result<(), String> {
    logged("unload_mcp_server", async move {
        blocking(move || mcp::unload(&name, &sandbox)).await
    })
    .await
}
