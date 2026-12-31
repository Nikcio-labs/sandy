use super::helpers::blocking;
use crate::desktop::{self, HtmlPreviews, Sessions};
use tauri::{AppHandle, Manager};

// Remote error text, PTY traffic and file contents must stay out of the diagnostic log.
#[tauri::command]
pub(super) async fn desktop_directory(
    name: String,
    path: String,
) -> Result<desktop::Directory, String> {
    blocking(move || desktop::directory(&name, &path)).await
}

#[tauri::command]
pub(super) async fn desktop_preview(
    name: String,
    path: String,
) -> Result<desktop::Preview, String> {
    blocking(move || desktop::preview(&name, &path)).await
}

#[tauri::command]
pub(super) async fn desktop_save(
    name: String,
    path: String,
    original: String,
    text: String,
) -> Result<(), String> {
    blocking(move || desktop::save(&name, &path, &original, &text)).await
}

#[tauri::command]
pub(super) async fn desktop_create(
    name: String,
    path: String,
    entry_name: String,
    directory: bool,
) -> Result<String, String> {
    blocking(move || desktop::create(&name, &path, &entry_name, directory)).await
}

#[tauri::command]
pub(super) async fn desktop_rename(
    name: String,
    path: String,
    new_name: String,
) -> Result<String, String> {
    blocking(move || desktop::rename(&name, &path, &new_name)).await
}

#[tauri::command]
pub(super) async fn desktop_delete(name: String, path: String) -> Result<(), String> {
    blocking(move || desktop::delete(&name, &path)).await
}

#[tauri::command]
pub(super) async fn desktop_properties(
    name: String,
    path: String,
) -> Result<desktop::FileProperties, String> {
    blocking(move || desktop::properties(&name, &path)).await
}

#[tauri::command]
pub(super) async fn desktop_download(
    app: AppHandle,
    name: String,
    path: String,
) -> Result<bool, String> {
    blocking(move || desktop::download(&app, &name, &path)).await
}

#[tauri::command]
pub(super) async fn desktop_upload(
    app: AppHandle,
    name: String,
    path: String,
    drop_id: Option<String>,
) -> Result<usize, String> {
    blocking(move || desktop::upload(&app, &name, &path, drop_id)).await
}

#[tauri::command]
pub(super) async fn desktop_ports(
    name: String,
    binding: Option<desktop::Binding>,
) -> Result<Vec<desktop::PublishedPort>, String> {
    blocking(move || desktop::ports(&name, binding)).await
}

#[tauri::command]
pub(super) async fn desktop_session(
    app: AppHandle,
    name: String,
    chat: bool,
    cols: u16,
    rows: u16,
) -> Result<desktop::Attachment, String> {
    blocking(move || app.state::<Sessions>().open(&name, chat, cols, rows)).await
}

#[tauri::command]
pub(super) async fn desktop_read(
    app: AppHandle,
    id: String,
) -> Result<tauri::ipc::Response, String> {
    blocking(move || app.state::<Sessions>().read(&id))
        .await
        .map(tauri::ipc::Response::new)
}

#[tauri::command]
pub(super) async fn desktop_control(
    app: AppHandle,
    id: String,
    action: desktop::Control,
) -> Result<(), String> {
    blocking(move || app.state::<Sessions>().control(&id, action)).await
}

#[tauri::command]
pub(super) async fn desktop_html_preview(
    app: AppHandle,
    name: String,
    path: String,
    html: String,
    id: Option<String>,
) -> Result<desktop::HtmlPreviewHandle, String> {
    blocking(move || {
        app.state::<HtmlPreviews>()
            .register(&name, &path, html, id.as_deref())
    })
    .await
}

#[tauri::command]
pub(super) async fn desktop_html_preview_close(app: AppHandle, id: String) -> Result<(), String> {
    app.state::<HtmlPreviews>().remove(&id);
    Ok(())
}
