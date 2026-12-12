//! Regression tests for the app-level command ACL.
//!
//! Registering a handler with `generate_handler!` does not gate it: tauri only
//! enforces the ACL on custom commands when the app declares an ACL manifest.
//! These tests resolve the manifest that `build.rs` generates and assert which
//! window capabilities can invoke which command.
#![allow(clippy::unwrap_used, clippy::expect_used, clippy::panic)]

use std::collections::BTreeSet;
use std::fs;
use std::path::{Path, PathBuf};

use serde_json::Value;

fn package_root() -> PathBuf {
    PathBuf::from(env!("CARGO_MANIFEST_DIR"))
}

fn read_json(path: &Path) -> Value {
    let source =
        fs::read_to_string(path).unwrap_or_else(|error| panic!("read {}: {error}", path.display()));
    serde_json::from_str(&source)
        .unwrap_or_else(|error| panic!("parse {}: {error}", path.display()))
}

/// The command names `build.rs` asks tauri-build to turn into permissions.
fn declared_commands() -> BTreeSet<String> {
    let source = fs::read_to_string(package_root().join("build.rs")).unwrap();
    let marker = "const COMMANDS: &[&str] = &[";
    let start = source
        .find(marker)
        .expect("build.rs must declare the app commands")
        + marker.len();
    let end = source[start..]
        .find("];")
        .expect("unterminated build.rs command list")
        + start;
    source[start..end]
        .split('"')
        .skip(1)
        .step_by(2)
        .map(str::to_owned)
        .collect()
}

/// The command names passed to `tauri::generate_handler!`.
fn registered_commands() -> BTreeSet<String> {
    let source = fs::read_to_string(package_root().join("src/commands/mod.rs")).unwrap();
    let marker = "tauri::generate_handler![";
    let start = source
        .find(marker)
        .expect("commands::handlers must use generate_handler!")
        + marker.len();
    let end = source[start..]
        .find(']')
        .expect("unterminated generate_handler! list")
        + start;
    source[start..end]
        .split(',')
        .map(str::trim)
        .filter(|item| !item.is_empty())
        .map(|item| {
            item.rsplit("::")
                .next()
                .expect("command path has no name")
                .to_owned()
        })
        .collect()
}

/// The app commands a capability allows, resolved from the generated ACL.
fn allowed_commands(capability: &str) -> BTreeSet<String> {
    let acl = read_json(&package_root().join("gen/schemas/acl-manifests.json"));
    let capabilities = read_json(&package_root().join("gen/schemas/capabilities.json"));
    let app_permissions = acl
        .get("__app-acl__")
        .expect("no app ACL manifest: build.rs must declare AppManifest")
        .get("permissions")
        .and_then(Value::as_object)
        .expect("app ACL manifest has no permissions");
    let capability = capabilities
        .get(capability)
        .unwrap_or_else(|| panic!("capability {capability} was not generated"));

    let mut allowed = BTreeSet::new();
    for entry in capability
        .get("permissions")
        .and_then(Value::as_array)
        .expect("capability has no permissions")
    {
        let identifier = match entry {
            Value::String(identifier) => identifier.as_str(),
            Value::Object(entry) => entry
                .get("identifier")
                .and_then(Value::as_str)
                .expect("permission entry has no identifier"),
            _ => panic!("unexpected permission entry {entry}"),
        };
        // Plugin permissions do not resolve in the app manifest; the remaining
        // unprefixed identifiers are the app command permissions.
        if let Some(permission) = app_permissions.get(identifier) {
            for command in permission
                .get("commands")
                .and_then(|commands| commands.get("allow"))
                .and_then(Value::as_array)
                .expect("app permission has no allowed commands")
            {
                allowed.insert(
                    command
                        .as_str()
                        .expect("allowed command is not a string")
                        .to_owned(),
                );
            }
        }
    }
    allowed
}

#[test]
fn build_script_declares_every_registered_command() {
    let registered = registered_commands();
    assert!(!registered.is_empty(), "no commands are registered");
    assert_eq!(
        registered,
        declared_commands(),
        "every command in generate_handler! needs an entry in build.rs so it can be permission-gated"
    );
}

#[test]
fn main_window_can_invoke_every_app_command() {
    assert_eq!(
        allowed_commands("default"),
        declared_commands(),
        "the main window capability must allow every declared app command"
    );
}

#[test]
fn setup_window_gets_only_its_command_subset() {
    let expected: BTreeSet<String> = [
        "check_setup",
        "reveal_main",
        "close_splash",
        "open_setup_window",
        "quit_app",
        "open_installer_terminal",
        "enable_image_paste",
        "setup_ssh",
        "login",
    ]
    .into_iter()
    .map(str::to_owned)
    .collect();
    let declared = declared_commands();
    assert!(
        expected.is_subset(&declared),
        "the setup command list contains a command build.rs does not declare"
    );
    assert_eq!(
        allowed_commands("setup"),
        expected,
        "the setup window must allow only its command subset"
    );
}

#[test]
fn splash_window_has_no_app_commands() {
    assert!(
        allowed_commands("splash").is_empty(),
        "the splash window renders no app commands and must not be granted any"
    );
}

#[test]
fn plugin_command_permission_is_unchanged() {
    let capabilities = read_json(&package_root().join("gen/schemas/capabilities.json"));
    let opener = capabilities["default"]["permissions"]
        .as_array()
        .expect("main capability has no permissions")
        .iter()
        .find(|entry| {
            entry.get("identifier").and_then(Value::as_str) == Some("opener:allow-open-path")
        })
        .expect("main capability lost the opener path permission");
    assert_eq!(
        opener.get("allow"),
        Some(&serde_json::json!([{ "path": "$APPDATA" }])),
        "adding app command permissions must not widen the opener path scope"
    );
}
