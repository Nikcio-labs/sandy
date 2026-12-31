//! Tauri command handlers, grouped by the app feature they serve.
//!
//! Each command is a thin wrapper that moves blocking work onto Tauri's blocking worker pool; the domain logic lives in `sbx`, `catalog`, `environments`, `mcp`, `preferences`, and `setup`. [`helpers`] holds the plumbing shared by the feature modules, and [`handlers`] is the single composition root.
//!
//! Registration is one explicit compile-time list: Tauri's handler macro cannot be extended at runtime, so feature modules cannot append their commands to it themselves.

mod connect;
mod create;
mod dashboard;
mod desktop;
mod helpers;
mod mcp;
mod preferences;
mod settings;
mod setup;
mod templates;

pub(crate) fn handlers() -> Box<tauri::ipc::InvokeHandler<tauri::Wry>> {
    Box::new(tauri::generate_handler![
        setup::check_setup,
        setup::reveal_main,
        setup::close_splash,
        setup::open_setup_window,
        setup::quit_app,
        setup::open_installer_terminal,
        setup::setup_ssh,
        setup::login,
        dashboard::sandboxes,
        dashboard::restart_daemon,
        dashboard::start_sandbox,
        dashboard::stop_sandbox,
        dashboard::restart_sandbox,
        dashboard::remove_sandbox,
        connect::open_terminal,
        connect::open_vscode,
        desktop::desktop_save,
        desktop::desktop_create,
        desktop::desktop_rename,
        desktop::desktop_delete,
        desktop::desktop_properties,
        connect::connection_info,
        desktop::desktop_directory,
        desktop::desktop_preview,
        desktop::desktop_download,
        desktop::desktop_upload,
        desktop::desktop_ports,
        desktop::desktop_session,
        desktop::desktop_read,
        desktop::desktop_control,
        desktop::desktop_html_preview,
        desktop::desktop_html_preview_close,
        preferences::get_preferences,
        preferences::dismiss_clipboard_tip,
        settings::list_settings,
        settings::set_setting,
        settings::unset_setting,
        settings::trusted_sources,
        settings::trust_source,
        settings::list_secrets,
        settings::set_secret,
        settings::remove_secret,
        settings::read_debug_log,
        settings::clear_debug_log,
        settings::debug_log_dir,
        create::get_providers,
        create::save_providers,
        create::provider_versions,
        create::discover_kits,
        create::pick_workspace,
        create::pick_template_path,
        create::pick_kit_folder,
        templates::check_kit_patterns,
        templates::save_template,
        templates::pick_local_template_file,
        templates::add_local_template,
        templates::list_templates,
        templates::template_warnings,
        templates::read_template_details,
        templates::update_template,
        templates::update_template_yaml,
        templates::delete_template,
        templates::launch_template,
        mcp::mcp_servers,
        mcp::inspect_mcp_server,
        mcp::inspect_sandbox_mcp,
        mcp::mcp_server_sandboxes,
        mcp::add_mcp_server,
        mcp::remove_mcp_server,
        mcp::authorize_mcp_server,
        mcp::load_mcp_server,
        mcp::unload_mcp_server,
    ])
}
