use tauri_build::{AppManifest, Attributes};

// tauri-build turns each name here into an `allow-<name>` / `deny-<name>`
// permission. With an app manifest present the ACL fails closed: a command
// missing from this list has no permission to grant, so Tauri denies it on
// every window.
const COMMANDS: &[&str] = &[
    "check_setup",
    "reveal_main",
    "close_splash",
    "open_setup_window",
    "quit_app",
    "open_installer_terminal",
    "setup_ssh",
    "restart_daemon",
    "login",
    "sandboxes",
    "start_sandbox",
    "stop_sandbox",
    "restart_sandbox",
    "remove_sandbox",
    "open_terminal",
    "connection_info",
    "get_preferences",
    "dismiss_clipboard_tip",
    "list_settings",
    "set_setting",
    "unset_setting",
    "trusted_sources",
    "trust_source",
    "list_secrets",
    "set_secret",
    "remove_secret",
    "read_debug_log",
    "clear_debug_log",
    "debug_log_dir",
    "get_providers",
    "save_providers",
    "provider_versions",
    "discover_kits",
    "pick_workspace",
    "pick_template_path",
    "pick_kit_folder",
    "check_kit_patterns",
    "save_template",
    "pick_local_template_file",
    "add_local_template",
    "list_templates",
    "template_warnings",
    "read_template_details",
    "update_template",
    "update_template_yaml",
    "delete_template",
    "launch_template",
    "mcp_servers",
    "inspect_mcp_server",
    "inspect_sandbox_mcp",
    "mcp_server_sandboxes",
    "add_mcp_server",
    "remove_mcp_server",
    "authorize_mcp_server",
    "load_mcp_server",
    "unload_mcp_server",
];

// A build script has no caller to report a failed build to, and a missing ACL
// would silently reopen every command on every window.
#[allow(clippy::expect_used)]
fn main() {
    // Without an app ACL manifest tauri skips command authorization for local
    // windows entirely, which leaves the capability files gating only plugin
    // commands.
    tauri_build::try_build(Attributes::new().app_manifest(AppManifest::new().commands(COMMANDS)))
        .expect("failed to run tauri-build");
}
