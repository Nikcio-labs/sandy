mod local;
mod remote;

use std::{collections::HashSet, fs, path::Path};

use sandy_external::sbx::mcp as gateway;
use serde::{Deserialize, Serialize};

pub(super) fn launch() -> Result<i32, String> {
    local::launch()
}

#[derive(Serialize)]
pub(crate) struct Server {
    name: String,
    transport: String,
    status: String,
}

#[derive(Deserialize, PartialEq)]
#[serde(rename_all = "lowercase")]
enum Kind {
    Remote,
    Manifest,
    Command,
}

#[derive(Deserialize)]
struct Variable {
    key: String,
    value: String,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct Input {
    name: String,
    kind: Kind,
    url: String,
    command: String,
    args: Vec<String>,
    dir: String,
    env: Vec<Variable>,
    skip_auth: bool,
    client_id: String,
    #[serde(default)]
    remote: remote::Settings,
}

pub(crate) fn validate_name(name: &str) -> Result<(), String> {
    if name.is_empty()
        || name.starts_with('-')
        || name.eq_ignore_ascii_case("none")
        || !name
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || b"._-".contains(&b))
    {
        return Err("Invalid MCP server name. Use letters, numbers, dots, underscores or hyphens; none is reserved.".into());
    }
    Ok(())
}

// Mirrors the frontend absolutePathCheck so accepted paths stay consistent across platforms.
fn is_absolute_path(value: &str) -> bool {
    let bytes = value.as_bytes();
    value.starts_with('/')
        || value.starts_with("\\\\")
        || (bytes.len() >= 3
            && bytes[0].is_ascii_alphabetic()
            && bytes[1] == b':'
            && matches!(bytes[2], b'\\' | b'/'))
}

impl Input {
    fn validate(&mut self) -> Result<(), String> {
        validate_name(&self.name)?;
        crate::sbx::validate_cli_operand(&self.name, "MCP server name")?;
        if self.name.len() > MAX_NAME {
            return Err(format!(
                "Use at most {MAX_NAME} characters for the server name."
            ));
        }
        if self.kind != Kind::Command {
            if self.url.contains(char::is_control) || self.client_id.contains(char::is_control) {
                return Err("The URL and client ID cannot contain control characters.".into());
            }
            let url = tauri::Url::parse(&self.url).map_err(|_| "Enter a valid server URL.")?;
            if !matches!(url.scheme(), "http" | "https")
                || !url.has_host()
                || !url.username().is_empty()
                || url.password().is_some()
            {
                return Err("Use an HTTP or HTTPS URL without embedded credentials.".into());
            }
            if !self.env.is_empty() {
                return Err("Environment variables require a local command.".into());
            }
            self.url = url.into();
            if self.kind == Kind::Remote {
                self.remote.validate(&self.client_id, self.skip_auth)?;
            }
            return Ok(());
        }
        self.dir = self.dir.trim().to_string();
        if self.command.trim().is_empty()
            || self.command.contains('\0')
            || self.args.iter().any(|arg| arg.contains('\0'))
            || self.dir.contains('\0')
        {
            return Err("Enter a valid executable, arguments and working directory.".into());
        }
        if self.args.iter().any(|arg| arg.contains("\r\n")) {
            return Err("MCP command arguments cannot contain CRLF line endings.".into());
        }
        if !self.dir.is_empty() && !is_absolute_path(&self.dir) {
            return Err("Enter an absolute working folder path.".into());
        }
        let mut keys = HashSet::new();
        for Variable { key, value } in &self.env {
            if key.is_empty()
                || key.as_bytes()[0].is_ascii_digit()
                || !key.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'_')
                || !keys.insert(key.to_ascii_uppercase())
                || value.contains('\0')
            {
                return Err("Use unique environment names starting with a letter or underscore and containing only letters, numbers or underscores. Values cannot contain NUL.".into());
            }
            if value.trim().is_empty() {
                return Err(
                    "Enter a value for each environment variable, or remove the row.".into(),
                );
            }
        }
        Ok(())
    }
}

// A hex-encoded record name plus ".json" must fit a 255-byte path component.
const MAX_NAME: usize = 125;

struct RegistrationLock(fs::File);

impl Drop for RegistrationLock {
    fn drop(&mut self) {
        // A concurrent fork can briefly hold a copy of the descriptor until exec. Release explicitly rather than waiting for its last close.
        let _ = self.0.unlock();
    }
}

// sbx add replaces existing registrations. Keep the existence check and credential bookkeeping serialized even across separate Sandy instances.
fn lock(root: &Path) -> Result<RegistrationLock, String> {
    let dir = root.join("mcp");
    fs::create_dir_all(&dir).map_err(|_| "Cannot create the MCP data directory.")?;
    let file = fs::File::options()
        .create(true)
        .truncate(false)
        .write(true)
        .open(dir.join("registrations.lock"))
        .map_err(|_| "Cannot open the MCP registration lock.")?;
    file.try_lock().map_err(|e| match e {
        fs::TryLockError::WouldBlock => "Another MCP registration change is in progress.",
        fs::TryLockError::Error(_) => "Cannot lock the MCP data directory.",
    })?;
    Ok(RegistrationLock(file))
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct SandboxMcp {
    mode: Option<String>,
    servers: Option<Vec<String>>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct ServerDetails {
    url: Option<String>,
    registry_url: Option<String>,
    image: Option<String>,
    command: Vec<String>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct ServerAttachments {
    sandboxes: Vec<AttachedSandbox>,
    /// Stopped sandboxes whose gateway state could not be read.
    stopped: u32,
    /// Running or unknown-state sandboxes whose gateway state could not be read.
    unchecked: u32,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct AttachedSandbox {
    name: String,
    state: String,
}

fn server_name(value: &serde_json::Value) -> Option<String> {
    match value {
        serde_json::Value::String(name) => Some(name.clone()),
        serde_json::Value::Object(row) => ["name", "server", "server_name"]
            .into_iter()
            .find_map(|key| row.get(key)?.as_str())
            .map(str::to_string),
        _ => None,
    }
}

fn is_stopped(state: &str) -> bool {
    state
        .trim_start_matches(['•', '○'])
        .trim()
        .eq_ignore_ascii_case("stopped")
}

fn server_details(raw: sandy_external::sbx::wire::McpServerInspect) -> ServerDetails {
    ServerDetails {
        url: raw.url.filter(|value| !value.is_empty()),
        registry_url: raw.registry_url.filter(|value| !value.is_empty()),
        image: raw.image.filter(|value| !value.is_empty()),
        command: raw.command.unwrap_or_default(),
    }
}

pub(crate) fn inspect_server(name: &str) -> Result<ServerDetails, String> {
    validate_name(name)?;
    Ok(server_details(gateway::inspect_server(name)?))
}

pub(crate) fn inspect(sandbox: &str) -> Result<SandboxMcp, String> {
    crate::sbx::validate_sandbox_name(sandbox)?;
    sandbox_mcp(gateway::inspect_sandbox(sandbox)?)
}

/// Find the local sandboxes whose gateway currently has this registration attached. `sbx mcp ls` only reports host registrations, so attachment state has to come from each sandbox's summary. Stopped sandboxes that cannot be checked are counted separately from unreadable running sandboxes.
pub(crate) fn attachments(name: &str) -> Result<ServerAttachments, String> {
    validate_name(name)?;
    let deadline = std::time::Instant::now() + sandy_external::sbx::cli::COMPOSITE_READ_DEADLINE;
    let remaining = || deadline.saturating_duration_since(std::time::Instant::now());
    let mut sandboxes = Vec::new();
    let mut stopped = 0u32;
    let mut unchecked = 0u32;
    for sandbox in crate::sbx::list_sandboxes_within(remaining())? {
        let budget = remaining();
        let state = if budget.is_zero() {
            None
        } else {
            gateway::inspect_sandbox_within(&sandbox.name, budget)
                .and_then(sandbox_mcp)
                .ok()
                .and_then(|state| state.servers)
        };
        match state {
            Some(servers) if servers.iter().any(|server| server == name) => {
                sandboxes.push(AttachedSandbox {
                    name: sandbox.name,
                    state: sandbox.state,
                });
            }
            Some(_) => {}
            None if is_stopped(&sandbox.state) => stopped += 1,
            // Missing MCP fields or an unreadable summary cannot prove the server is absent from this sandbox.
            None => unchecked += 1,
        }
    }
    sandboxes.sort_by(|left, right| left.name.cmp(&right.name));
    Ok(ServerAttachments {
        sandboxes,
        stopped,
        unchecked,
    })
}

fn sandbox_mcp(summary: sandy_external::sbx::wire::SandboxSummary) -> Result<SandboxMcp, String> {
    let mode = summary
        .mcp_mode
        .filter(|mode| !mode.is_empty() && mode != "-");
    let servers = match summary.mcp_servers {
        Some(rows) => Some(
            rows.iter()
                .map(|row| {
                    server_name(row).ok_or(
                        "Unexpected sbx inspect --json output: an MCP server entry has no name.",
                    )
                })
                .collect::<Result<Vec<_>, _>>()?,
        ),
        // A reported gateway flag is enough to know there are no attachments; an older CLI that omits every MCP field cannot answer at all.
        None if summary.mcp_gateway == Some(false) => Some(Vec::new()),
        None => None,
    };
    Ok(SandboxMcp { mode, servers })
}

pub(crate) fn list() -> Result<Vec<Server>, String> {
    Ok(gateway::list()?
        .into_iter()
        .map(|entry| Server {
            name: entry.name,
            transport: entry.transport.or(entry.server_type).unwrap_or_default(),
            status: entry.status.unwrap_or_default(),
        })
        .collect())
}

pub(crate) fn add(root: &Path, mut input: Input) -> Result<(), String> {
    input.validate()?;
    let _guard = lock(root)?;
    let name = input.name.clone();
    if list()?.iter().any(|server| server.name == name) {
        return Err("That server is already registered. Remove it before adding it again.".into());
    }
    // An external `sbx mcp rm` cannot clean up a Sandy credential.
    local::cleanup(root, &name)?;
    match input.kind {
        Kind::Command => local::register(root, input, |command, args, dir| {
            gateway::add_command(&name, command, args, dir)
        }),
        Kind::Remote => remote::register(&input),
        Kind::Manifest => gateway::add_url(&name, &input.url, None),
    }
}

pub(crate) fn remove(root: &Path, name: &str) -> Result<(), String> {
    validate_name(name)?;
    let _guard = lock(root)?;
    gateway::remove(name)?;
    if name.len() > MAX_NAME {
        return Ok(());
    }
    local::cleanup(root, name)
        .map_err(|error| format!("Server removed, but cleanup failed: {error}"))
}

pub(crate) fn authorize(name: &str) -> Result<(), String> {
    validate_name(name)?;
    gateway::authorize(name)
}

pub(crate) fn load(name: &str, sandbox: &str) -> Result<(), String> {
    validate_name(name)?;
    crate::sbx::validate_sandbox_name(sandbox)?;
    gateway::load(name, sandbox)
}

pub(crate) fn unload(name: &str, sandbox: &str) -> Result<(), String> {
    validate_name(name)?;
    crate::sbx::validate_sandbox_name(sandbox)?;
    gateway::unload(name, sandbox)
}

#[cfg(test)]
#[allow(clippy::unwrap_used)]
mod tests {
    use super::*;

    pub(super) fn input() -> Input {
        Input {
            name: "test-server".into(),
            kind: Kind::Command,
            command: "node".into(),
            args: vec![],
            dir: String::new(),
            url: String::new(),
            skip_auth: false,
            client_id: String::new(),
            remote: remote::Settings::default(),
            env: vec![Variable {
                key: "API_KEY".into(),
                value: "private".into(),
            }],
        }
    }

    #[test]
    fn concurrent_registrations_cannot_change_the_same_credential() {
        let root = std::env::temp_dir().join(uuid::Uuid::new_v4().to_string());
        let first = lock(&root).unwrap();
        assert!(lock(&root).is_err());
        drop(first);
        drop(lock(&root).unwrap());
        fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn rejects_invalid_registration_operands_before_running_cli() {
        let mut registration = input();
        for name in [".", "..", "_x", &"x".repeat(MAX_NAME + 1)] {
            registration.name = name.into();
            assert!(registration.validate().is_err());
        }
        registration.name = "remote".into();
        registration.kind = Kind::Remote;
        registration.env.clear();
        registration.url = "https://example.org/a\0b".into();
        assert!(registration.validate().is_err());
        registration.url = "https://example.org".into();
        registration.client_id = "client\nid".into();
        assert!(registration.validate().is_err());
    }

    #[test]
    fn rejects_options_and_reserved_names() {
        for name in ["--all", "a,b", "NoNe", "", "../x"] {
            assert!(validate_name(name).is_err());
        }
    }

    #[test]
    fn rejects_ambiguous_environment_without_echoing_credentials() {
        for key in ["api_key", "FOO=BAR", "1token", ""] {
            let mut registration = input();
            registration.env.push(Variable {
                key: key.into(),
                value: "private".into(),
            });
            assert!(!registration.validate().unwrap_err().contains("private"));
        }
    }

    #[test]
    fn rejects_relative_working_folders_and_blank_environment_values() {
        let mut registration = input();
        for dir in ["relative/path", "./relative", "C:relative"] {
            registration.dir = dir.into();
            assert!(registration.validate().is_err());
        }
        for dir in ["/tmp/work", "C:\\work", "C:/work", "\\\\server\\share"] {
            registration.dir = format!(" {dir} ");
            registration.validate().unwrap();
            assert_eq!(registration.dir, dir);
        }
        registration.dir = String::new();
        registration.validate().unwrap();

        let mut registration = input();
        registration.env[0].value = String::new();
        assert_eq!(
            registration.validate().unwrap_err(),
            "Enter a value for each environment variable, or remove the row."
        );
        registration.env[0].value = "   ".into();
        assert_eq!(
            registration.validate().unwrap_err(),
            "Enter a value for each environment variable, or remove the row."
        );
        registration.env[0].value = "private".into();
        registration.validate().unwrap();
    }

    #[test]
    fn rejects_crlf_in_local_command_arguments() {
        let mut registration = input();
        registration.args = vec!["line\r\nbreak".into()];
        let error = registration.validate().unwrap_err();
        assert!(error.contains("CRLF"), "{error}");
        registration.args = vec!["line\nbreak".into(), "line\rbreak".into(), String::new()];
        registration.validate().unwrap();
    }

    #[test]
    fn remote_cannot_silently_discard_env_or_register_passwords() {
        let mut registration = input();
        registration.kind = Kind::Remote;
        registration.url = "https://example.org/mcp".into();
        assert!(registration.validate().is_err());
        registration.env.clear();
        registration.validate().unwrap();
        registration.url = "https://user:private@example.org/mcp".into();
        assert!(!registration.validate().unwrap_err().contains("private"));
    }

    #[test]
    fn sandbox_attachment_mapping_preserves_empty_and_unavailable() {
        use sandy_external::sbx::wire::SandboxSummary;
        use serde_json::json;

        let empty = sandbox_mcp(SandboxSummary {
            mcp_gateway: Some(true),
            mcp_mode: Some("static".into()),
            mcp_servers: Some(Vec::new()),
        })
        .unwrap();
        assert_eq!(empty.mode.as_deref(), Some("static"));
        assert_eq!(empty.servers.as_deref(), Some([].as_slice()));

        let rows = sandbox_mcp(SandboxSummary {
            mcp_gateway: Some(true),
            mcp_mode: Some("dynamic".into()),
            mcp_servers: Some(vec![
                json!("notion"),
                json!({"name": "filesystem", "status": "ready"}),
                json!({"server_name": "linear"}),
            ]),
        })
        .unwrap();
        assert_eq!(rows.servers.unwrap(), ["notion", "filesystem", "linear"]);

        let unavailable = sandbox_mcp(SandboxSummary::default()).unwrap();
        assert_eq!(unavailable.mode, None);
        assert_eq!(unavailable.servers, None);
        let no_gateway = sandbox_mcp(SandboxSummary {
            mcp_gateway: Some(false),
            ..SandboxSummary::default()
        })
        .unwrap();
        assert_eq!(no_gateway.servers.as_deref(), Some([].as_slice()));
        let dash = sandbox_mcp(SandboxSummary {
            mcp_mode: Some("-".into()),
            ..SandboxSummary::default()
        })
        .unwrap();
        assert_eq!(dash.mode, None);
        assert!(
            sandbox_mcp(SandboxSummary {
                mcp_servers: Some(vec![json!({"status": "ready"})]),
                ..SandboxSummary::default()
            })
            .is_err()
        );
    }

    #[test]
    fn stopped_state_and_server_details_normalize_cli_fields() {
        assert!(is_stopped("stopped"));
        assert!(is_stopped("○ Stopped"));
        assert!(!is_stopped("running"));
        assert!(!is_stopped(""));

        let details = server_details(sandy_external::sbx::wire::McpServerInspect {
            url: Some(String::new()),
            registry_url: Some("https://registry.example/server.json".into()),
            image: Some("docker.io/example/mcp:latest".into()),
            command: None,
        });
        assert_eq!(details.url, None);
        assert_eq!(
            details.registry_url.as_deref(),
            Some("https://registry.example/server.json")
        );
        assert_eq!(
            details.image.as_deref(),
            Some("docker.io/example/mcp:latest")
        );
        assert!(details.command.is_empty());
    }
}
