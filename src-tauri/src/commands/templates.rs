//! Templates: managing the saved environment library and launching templates
//! as sandboxes.

use crate::environments;
use crate::progress::LaunchProgress;

use super::helpers::{blocking, data_dir, logged};

#[tauri::command]
pub(super) async fn check_kit_patterns(checks: Vec<(String, String)>) -> Result<Vec<bool>, String> {
    logged("check_kit_patterns", async move {
        blocking(move || Ok(environments::check_kit_patterns(&checks))).await
    })
    .await
}

#[tauri::command]
pub(super) async fn save_template(
    app: tauri::AppHandle,
    request: environments::SaveTemplateRequest,
) -> Result<environments::SavedTemplate, String> {
    logged("save_template", async move {
        let root = data_dir(&app)?;
        blocking(move || environments::save_template(&root, request)).await
    })
    .await
}

#[tauri::command]
pub(super) async fn pick_local_template_file(
    app: tauri::AppHandle,
) -> Result<Option<String>, String> {
    logged("pick_local_template_file", async move {
        blocking(move || environments::pick_local_template_file(&app)).await
    })
    .await
}

#[tauri::command]
pub(super) async fn add_local_template(
    app: tauri::AppHandle,
    path: String,
) -> Result<environments::SavedTemplate, String> {
    logged("add_local_template", async move {
        let root = data_dir(&app)?;
        blocking(move || environments::add_local_template(&root, &path)).await
    })
    .await
}

#[tauri::command]
pub(super) async fn list_templates(
    app: tauri::AppHandle,
) -> Result<Vec<environments::SavedTemplate>, String> {
    logged("list_templates", async move {
        let root = data_dir(&app)?;
        blocking(move || environments::list_templates(&root)).await
    })
    .await
}

#[tauri::command]
pub(super) async fn template_warnings(app: tauri::AppHandle) -> Result<Vec<String>, String> {
    logged("template_warnings", async move {
        let root = data_dir(&app)?;
        blocking(move || environments::template_warnings(&root)).await
    })
    .await
}

#[tauri::command]
pub(super) async fn read_template_details(
    app: tauri::AppHandle,
    id: String,
) -> Result<environments::TemplateDetails, String> {
    logged("read_template_details", async move {
        let root = data_dir(&app)?;
        blocking(move || environments::read_template_details(&root, &id)).await
    })
    .await
}

#[tauri::command]
pub(super) async fn update_template(
    app: tauri::AppHandle,
    id: String,
    request: environments::UpdateTemplateRequest,
) -> Result<environments::SavedTemplate, String> {
    logged("update_template", async move {
        let root = data_dir(&app)?;
        blocking(move || environments::update_template(&root, &id, request)).await
    })
    .await
}

#[tauri::command]
pub(super) async fn update_template_yaml(
    app: tauri::AppHandle,
    id: String,
    content: String,
    expected_content: String,
) -> Result<environments::SavedTemplate, String> {
    logged("update_template_yaml", async move {
        let root = data_dir(&app)?;
        blocking(move || {
            environments::update_template_yaml(&root, &id, &content, &expected_content)
        })
        .await
    })
    .await
}

#[tauri::command]
pub(super) async fn delete_template(app: tauri::AppHandle, id: String) -> Result<(), String> {
    logged("delete_template", async move {
        let root = data_dir(&app)?;
        blocking(move || environments::delete_template(&root, &id)).await
    })
    .await
}

#[tauri::command]
pub(super) async fn launch_template(
    app: tauri::AppHandle,
    on_progress: tauri::ipc::Channel<LaunchProgress>,
    id: String,
    name: Option<String>,
    workspace: Option<String>,
) -> Result<environments::LaunchOutcome, String> {
    logged("launch_template", async move {
        let root = data_dir(&app)?;
        blocking(move || {
            environments::launch_template(&root, &id, name, workspace, &mut |progress| {
                // A closed or slow UI must not fail or block the launch.
                let _ = on_progress.send(progress);
            })
        })
        .await
    })
    .await
}
