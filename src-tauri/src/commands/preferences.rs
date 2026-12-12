//! Sandy-owned preferences, such as dismissing one-time tips.

use crate::preferences;

use super::helpers::{blocking, data_dir, logged};

#[tauri::command]
pub(super) async fn get_preferences(
    app: tauri::AppHandle,
) -> Result<preferences::Preferences, String> {
    logged("get_preferences", async move {
        let root = data_dir(&app)?;
        blocking(move || Ok(preferences::load(&root))).await
    })
    .await
}

#[tauri::command]
pub(super) async fn dismiss_clipboard_tip(
    app: tauri::AppHandle,
) -> Result<preferences::Preferences, String> {
    logged("dismiss_clipboard_tip", async move {
        let root = data_dir(&app)?;
        blocking(move || preferences::dismiss_clipboard_tip(&root)).await
    })
    .await
}
