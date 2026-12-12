//! Settings: CLI settings, stored secrets, and the diagnostic log.

use std::sync::Arc;

use tauri::Manager;

use crate::{environments, logging, sbx};

use super::helpers::{blocking, data_dir, logged};

#[tauri::command]
pub(super) async fn list_settings() -> Result<Vec<sbx::SettingRecord>, String> {
    logged("list_settings", async move {
        blocking(sbx::list_settings).await
    })
    .await
}

#[tauri::command]
pub(super) async fn set_setting(key: String, value_json: String) -> Result<String, String> {
    logged("set_setting", async move {
        blocking(move || sbx::set_setting(&key, &value_json)).await
    })
    .await
}

#[tauri::command]
pub(super) async fn unset_setting(key: String) -> Result<String, String> {
    logged("unset_setting", async move {
        blocking(move || sbx::unset_setting(&key)).await
    })
    .await
}

#[tauri::command]
pub(super) async fn trusted_sources() -> Result<Vec<String>, String> {
    logged("trusted_sources", async move {
        blocking(environments::trusted_sources).await
    })
    .await
}

#[tauri::command]
pub(super) async fn trust_source(repository: String) -> Result<String, String> {
    logged("trust_source", async move {
        blocking(move || environments::trust_source(&repository)).await
    })
    .await
}

#[tauri::command]
pub(super) async fn list_secrets() -> Result<sbx::SecretList, String> {
    logged(
        "list_secrets",
        async move { blocking(sbx::list_secrets).await },
    )
    .await
}

#[tauri::command]
pub(super) async fn set_secret(
    secret_type: String,
    scope: String,
    name: String,
    value: String,
) -> Result<String, String> {
    logged("set_secret", async move {
        blocking(move || sbx::set_secret(&secret_type, &scope, &name, &value)).await
    })
    .await
}

#[tauri::command]
pub(super) async fn remove_secret(
    secret_type: String,
    scope: String,
    name: String,
) -> Result<String, String> {
    logged("remove_secret", async move {
        blocking(move || sbx::remove_secret(&secret_type, &scope, &name)).await
    })
    .await
}

/// The diagnostic log file, read from the end (newest last). The cap keeps
/// the payload bounded at 10 MiB.
#[tauri::command]
pub(super) async fn read_debug_log(app: tauri::AppHandle) -> Result<String, String> {
    let root = data_dir(&app)?;
    blocking(move || {
        let path = logging::log_path(&root);
        std::fs::read_to_string(&path).or_else(|error| match error.kind() {
            // A missing file is an empty log, not a failure: nothing has
            // been logged yet (or the user cleared it).
            std::io::ErrorKind::NotFound => Ok(String::new()),
            _ => Err(format!("Cannot read {}: {error}", path.display())),
        })
    })
    .await
}

/// The directory holding the diagnostic log file, so the Settings log viewer
/// can offer the user a way to reach it in the file manager.
#[tauri::command]
pub(super) async fn debug_log_dir(app: tauri::AppHandle) -> Result<String, String> {
    let root = data_dir(&app)?;
    Ok(root.to_string_lossy().into_owned())
}

/// Truncate the diagnostic log in place through the shared log file handle so
/// subsequent records remain immediately visible in Settings → Advanced.
#[tauri::command]
pub(super) async fn clear_debug_log(app: tauri::AppHandle) -> Result<(), String> {
    if let Some(log_file) = app.try_state::<Arc<logging::DiagnosticLogFile>>() {
        let log_file = Arc::clone(log_file.inner());
        return blocking(move || log_file.clear()).await;
    }
    let root = data_dir(&app)?;
    blocking(move || logging::clear_path(&logging::log_path(&root))).await
}
