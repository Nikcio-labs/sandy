//! First-run setup: the setup window lifecycle, status checks, and the
//! individual setup actions (installer, login, SSH, clipboard image paste).

use tauri::Manager;

use crate::{sbx, setup as app_setup};

use super::helpers::{blocking, logged};

#[tauri::command]
pub(super) async fn check_setup() -> Result<app_setup::SetupStatus, String> {
    logged("check_setup", async move {
        blocking(app_setup::check_setup).await
    })
    .await
}

/// Reveal the main window after first-run setup. Called from the setup
/// window, which would otherwise leave the app invisible behind its own
/// close; the splash is closed here too because the setup window may
/// finish without ever having shown itself (setup already complete).
#[tauri::command]
pub(super) async fn reveal_main(app: tauri::AppHandle) -> Result<(), String> {
    logged("reveal_main", async move {
        let main = app
            .get_webview_window("main")
            .ok_or_else(|| "main window is missing".to_string())?;
        main.show().map_err(|error| error.to_string())?;
        main.set_focus().map_err(|error| error.to_string())?;
        if let Some(splash) = app.get_webview_window("splash") {
            let _ = splash.close();
        }
        Ok(())
    })
    .await
}

/// Close the boot splash. The setup window calls this before showing the
/// wizard: the splash is always-on-top and would cover it, and the setup
/// window's capability does not grant closing other windows.
#[tauri::command]
pub(super) async fn close_splash(app: tauri::AppHandle) -> Result<(), String> {
    logged("close_splash", async move {
        if let Some(splash) = app.get_webview_window("splash") {
            let _ = splash.close();
        }
        Ok(())
    })
    .await
}

/// Reopen the setup window from the main window (e.g. the sandboxes page's
/// setup banner after the user skipped first-run setup). The setup window
/// re-runs its check when focused.
#[tauri::command]
pub(super) async fn open_setup_window(app: tauri::AppHandle) -> Result<(), String> {
    logged("open_setup_window", async move {
        let setup = app
            .get_webview_window("setup")
            .ok_or_else(|| "setup window is missing".to_string())?;
        setup.show().map_err(|error| error.to_string())?;
        setup.set_focus().map_err(|error| error.to_string())
    })
    .await
}

/// Quit the app from the setup window's close button. Closing the window
/// alone would reveal the main window (the destroyed-window fallback), so
/// quitting must exit the whole process.
#[tauri::command]
pub(super) async fn quit_app(app: tauri::AppHandle) -> Result<(), String> {
    logged("quit_app", async move {
        app.exit(0);
        Ok(())
    })
    .await
}

#[tauri::command]
pub(super) async fn open_installer_terminal() -> Result<(), String> {
    logged("open_installer_terminal", async move {
        blocking(sbx::open_installer_terminal).await
    })
    .await
}

#[tauri::command]
pub(super) async fn enable_image_paste() -> Result<(), String> {
    logged("enable_image_paste", async move {
        blocking(sbx::set_clipboard_image_paste).await
    })
    .await
}

#[tauri::command]
pub(super) async fn setup_ssh() -> Result<String, String> {
    logged("setup_ssh", async move { blocking(sbx::setup_ssh).await }).await
}

#[tauri::command]
pub(super) async fn login() -> Result<String, String> {
    logged("login", async move { blocking(sbx::run_login).await }).await
}
