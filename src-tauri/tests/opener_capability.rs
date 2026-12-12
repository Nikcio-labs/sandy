//! Guards the capabilities that let the UI invoke `plugin:opener` commands.
//!
//! Tauri enforces capabilities at runtime: a command missing from every
//! capability that targets a window is rejected before the plugin sees it,
//! and the changelog's link handler deliberately swallows that rejection.
//! The generated ACL manifest is the authority for which permission grants
//! which command and scope, so the checks below resolve capabilities through
//! it instead of hard-coding permission-to-command mappings.
//!
//! Tests may unwrap/expect freely — a panic is exactly the failure mode we want.
#![allow(clippy::unwrap_used, clippy::expect_used, clippy::panic)]

use std::collections::BTreeSet;
use std::fs;
use std::path::{Path, PathBuf};

use serde_json::Value;

const OPENER: &str = "opener";

fn manifest_dir() -> PathBuf {
    PathBuf::from(env!("CARGO_MANIFEST_DIR"))
}

fn load_json(path: &Path) -> Value {
    let text =
        fs::read_to_string(path).unwrap_or_else(|error| panic!("read {}: {error}", path.display()));
    serde_json::from_str(&text).unwrap_or_else(|error| panic!("parse {}: {error}", path.display()))
}

fn capabilities() -> Vec<Value> {
    let dir = manifest_dir().join("capabilities");
    let mut paths: Vec<PathBuf> = fs::read_dir(&dir)
        .unwrap_or_else(|error| panic!("read {}: {error}", dir.display()))
        .map(|entry| entry.unwrap().path())
        .filter(|path| {
            path.extension()
                .is_some_and(|extension| extension == "json")
        })
        .collect();
    paths.sort();
    paths.iter().map(|path| load_json(path)).collect()
}

fn acl_manifests() -> Value {
    let path = manifest_dir().join("gen/schemas/acl-manifests.json");
    load_json(&path)
}

#[derive(Default)]
struct Grants {
    commands: BTreeSet<String>,
    denied_commands: BTreeSet<String>,
    urls: BTreeSet<String>,
    denied_urls: BTreeSet<String>,
    paths: BTreeSet<String>,
    denied_paths: BTreeSet<String>,
}

fn resolve(window: &str, capabilities: &[Value], manifests: &Value) -> Grants {
    let mut grants = Grants::default();
    for capability in capabilities {
        let windows = capability["windows"].as_array().unwrap();
        if !windows.iter().any(|label| label.as_str() == Some(window)) {
            continue;
        }
        for entry in capability["permissions"].as_array().unwrap() {
            let mut visited = BTreeSet::new();
            match entry {
                Value::String(identifier) => {
                    add_permission(manifests, identifier, None, &mut grants, &mut visited);
                }
                Value::Object(map) => {
                    let identifier = map["identifier"].as_str().unwrap();
                    add_permission(manifests, identifier, Some(map), &mut grants, &mut visited);
                }
                other => panic!("unexpected capability permission entry: {other}"),
            }
        }
    }
    grants
}

fn add_permission(
    manifests: &Value,
    identifier: &str,
    entry: Option<&serde_json::Map<String, Value>>,
    grants: &mut Grants,
    visited: &mut BTreeSet<String>,
) {
    let Some((plugin, permission)) = identifier.split_once(':') else {
        return;
    };
    if plugin != OPENER || !visited.insert(identifier.to_owned()) {
        return;
    }

    let manifest = &manifests[OPENER];
    let Some(definition) = permission_definition(manifest, permission) else {
        return;
    };

    // A permission set (`opener:default`) expands to its member permissions;
    // each member carries the command allow/deny lists and scopes. The ACL
    // manifest lists members by bare name, so qualify them before recursing.
    if let Some(children) = definition.get("permissions").and_then(Value::as_array) {
        for child in children {
            add_permission(
                manifests,
                &qualified(plugin, child.as_str().unwrap()),
                None,
                grants,
                visited,
            );
        }
    }

    if let Some(commands) = definition.get("commands") {
        collect(commands.get("allow"), &mut grants.commands);
        collect(commands.get("deny"), &mut grants.denied_commands);
    }
    if let Some(scope) = definition.get("scope") {
        add_scope(scope, grants);
    }
    if let Some(entry) = entry {
        if let Some(allow) = entry.get("allow") {
            add_scope_entries(allow, false, grants);
        }
        if let Some(deny) = entry.get("deny") {
            add_scope_entries(deny, true, grants);
        }
    }
}

fn permission_definition<'a>(manifest: &'a Value, permission: &str) -> Option<&'a Value> {
    if permission == "default" {
        return manifest.get("default_permission");
    }
    manifest
        .get("permissions")
        .and_then(|all| all.get(permission))
        .or_else(|| {
            manifest
                .get("permission_sets")
                .and_then(|all| all.get(permission))
        })
}

fn qualified(plugin: &str, permission: &str) -> String {
    if permission.contains(':') {
        permission.to_owned()
    } else {
        format!("{plugin}:{permission}")
    }
}

fn collect(values: Option<&Value>, target: &mut BTreeSet<String>) {
    for value in values.and_then(Value::as_array).into_iter().flatten() {
        target.insert(value.as_str().unwrap().to_owned());
    }
}

fn add_scope(scope: &Value, grants: &mut Grants) {
    if let Some(allow) = scope.get("allow") {
        add_scope_entries(allow, false, grants);
    }
    if let Some(deny) = scope.get("deny") {
        add_scope_entries(deny, true, grants);
    }
}

fn add_scope_entries(entries: &Value, deny: bool, grants: &mut Grants) {
    for entry in entries.as_array().unwrap() {
        if let Some(url) = entry.get("url").and_then(Value::as_str) {
            let target = if deny {
                &mut grants.denied_urls
            } else {
                &mut grants.urls
            };
            target.insert(url.to_owned());
        }
        if let Some(path) = entry.get("path").and_then(Value::as_str) {
            let target = if deny {
                &mut grants.denied_paths
            } else {
                &mut grants.paths
            };
            target.insert(path.to_owned());
        }
    }
}

#[test]
fn resolver_expands_the_default_permission_set() {
    let mut grants = Grants::default();
    let mut visited = BTreeSet::new();
    add_permission(
        &acl_manifests(),
        "opener:default",
        None,
        &mut grants,
        &mut visited,
    );

    assert!(
        grants.commands.contains("open_url"),
        "commands: {:?}",
        grants.commands
    );
    assert!(
        grants.commands.contains("reveal_item_in_dir"),
        "commands: {:?}",
        grants.commands
    );
    for url in ["mailto:*", "tel:*", "http://*", "https://*"] {
        assert!(grants.urls.contains(url), "urls: {:?}", grants.urls);
    }
}

#[test]
fn main_window_can_open_https_links_from_release_notes() {
    let grants = resolve("main", &capabilities(), &acl_manifests());

    assert!(
        grants.commands.contains("open_url"),
        "main must allow plugin:opener|open_url; allowed: {:?}",
        grants.commands
    );
    assert!(!grants.denied_commands.contains("open_url"));
    assert!(grants.urls.contains("https://*"), "urls: {:?}", grants.urls);
    assert!(
        !grants.urls.iter().any(|url| url.starts_with("http://")),
        "plain http URLs must not be opened; urls: {:?}",
        grants.urls
    );
    assert!(
        grants.urls.iter().all(|url| url.starts_with("https://")),
        "only https URLs may be opened; urls: {:?}",
        grants.urls
    );
    assert!(grants.denied_urls.is_empty());
}

#[test]
fn main_window_open_path_stays_confined_to_app_data() {
    let grants = resolve("main", &capabilities(), &acl_manifests());

    assert!(
        grants.commands.contains("open_path"),
        "the debug-log folder button needs plugin:opener|open_path; allowed: {:?}",
        grants.commands
    );
    assert!(!grants.paths.is_empty(), "open_path has no path scope");
    assert!(
        grants.paths.iter().all(|path| path == "$APPDATA"),
        "open_path must stay scoped to $APPDATA; paths: {:?}",
        grants.paths
    );
    assert!(grants.denied_paths.is_empty());
}

#[test]
fn setup_and_splash_windows_cannot_use_the_opener_plugin() {
    let capabilities = capabilities();
    let manifests = acl_manifests();
    for window in ["setup", "splash"] {
        let grants = resolve(window, &capabilities, &manifests);
        assert!(
            grants.commands.is_empty(),
            "{window} must not be granted opener commands; allowed: {:?}",
            grants.commands
        );
        assert!(grants.urls.is_empty(), "{window} urls: {:?}", grants.urls);
        assert!(
            grants.paths.is_empty(),
            "{window} paths: {:?}",
            grants.paths
        );
    }
}
