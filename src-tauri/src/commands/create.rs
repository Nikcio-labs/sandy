//! Create wizard: provider configuration, kit discovery, and the workspace
//! and template-file pickers.

use crate::{catalog, environments};

use super::helpers::{blocking, data_dir, logged};

#[tauri::command]
pub(super) async fn get_providers(app: tauri::AppHandle) -> Result<Vec<catalog::Provider>, String> {
    logged("get_providers", async move {
        let root = data_dir(&app)?;
        blocking(move || catalog::get_providers(&root)).await
    })
    .await
}

#[tauri::command]
pub(super) async fn save_providers(
    app: tauri::AppHandle,
    providers: Vec<catalog::Provider>,
) -> Result<Vec<catalog::Provider>, String> {
    logged("save_providers", async move {
        let root = data_dir(&app)?;
        blocking(move || catalog::save_providers(&root, providers)).await
    })
    .await
}

#[tauri::command]
pub(super) async fn provider_versions(
    app: tauri::AppHandle,
    provider: catalog::Provider,
    refresh: Option<bool>,
) -> Result<Vec<String>, String> {
    logged("provider_versions", async move {
        let root = data_dir(&app)?;
        blocking(move || catalog::provider_versions(&root, provider, refresh.unwrap_or(false)))
            .await
    })
    .await
}

#[tauri::command]
pub(super) async fn discover_kits(
    app: tauri::AppHandle,
    providers: Vec<catalog::Provider>,
    refresh: Option<bool>,
) -> Result<catalog::Catalog, String> {
    logged("discover_kits", async move {
        let root = data_dir(&app)?;
        let refresh = refresh.unwrap_or(false);
        blocking(move || catalog::discover_kits(&root, providers, refresh)).await
    })
    .await
}

#[tauri::command]
pub(super) async fn pick_workspace(app: tauri::AppHandle) -> Result<Option<String>, String> {
    logged("pick_workspace", async move {
        blocking(move || environments::pick_workspace(&app)).await
    })
    .await
}

#[tauri::command]
pub(super) async fn pick_template_path(app: tauri::AppHandle) -> Result<Option<String>, String> {
    logged("pick_template_path", async move {
        blocking(move || environments::pick_template_path(&app)).await
    })
    .await
}

#[tauri::command]
pub(super) async fn pick_existing_template_path(
    app: tauri::AppHandle,
    current: Option<String>,
) -> Result<Option<String>, String> {
    logged("pick_existing_template_path", async move {
        blocking(move || environments::pick_existing_template_path(&app, current)).await
    })
    .await
}
