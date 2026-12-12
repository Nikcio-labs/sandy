mod local;

use std::{collections::HashSet, path::Path, sync::Mutex};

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
}

fn validate_name(name: &str) -> Result<(), String> {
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

impl Input {
    fn validate(&self) -> Result<(), String> {
        validate_name(&self.name)?;
        if self.kind != Kind::Command {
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
            return Ok(());
        }
        if self.command.trim().is_empty()
            || self.command.contains('\0')
            || self.args.iter().any(|arg| arg.contains('\0'))
            || self.dir.contains('\0')
        {
            return Err("Enter a valid executable, arguments and working directory.".into());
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
        }
        Ok(())
    }
}

// sbx add replaces an existing registration. Serialize the existence check,
// credential bookkeeping and mutation across concurrent IPC requests.
static REGISTRATIONS: Mutex<()> = Mutex::new(());

fn lock() -> Result<std::sync::MutexGuard<'static, ()>, String> {
    REGISTRATIONS
        .try_lock()
        .map_err(|_| "Another MCP registration change is in progress.".into())
}

pub(crate) fn list() -> Result<Vec<Server>, String> {
    Ok(gateway::list()?
        .servers
        .into_iter()
        .map(|entry| Server {
            name: entry.name,
            transport: entry.transport.unwrap_or_default(),
            status: entry.status.unwrap_or_default(),
        })
        .collect())
}

pub(crate) fn add(root: &Path, input: Input) -> Result<(), String> {
    input.validate()?;
    let _guard = lock()?;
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
        Kind::Remote => gateway::add_url(
            &name,
            &input.url,
            false,
            input.skip_auth,
            (!input.client_id.is_empty()).then_some(input.client_id.as_str()),
        ),
        Kind::Manifest => gateway::add_url(&name, &input.url, true, false, None),
    }
}

pub(crate) fn remove(root: &Path, name: &str) -> Result<(), String> {
    validate_name(name)?;
    let _guard = lock()?;
    gateway::remove(name)?;
    local::cleanup(root, name).map_err(|_| "Server removed, but Sandy could not clear its launcher credential. Unlock the credential store and add the same name again to retry cleanup.".into())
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
            env: vec![Variable {
                key: "API_KEY".into(),
                value: "private".into(),
            }],
        }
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
}
