use std::collections::HashSet;

use sandy_external::sbx::{commands, mcp as gateway};
use serde::Deserialize;

use super::{Input, Variable};

#[derive(Default, Deserialize)]
#[serde(default, rename_all = "camelCase")]
pub(super) struct Settings {
    metadata: String,
    resource: String,
    scopes: Vec<String>,
    no_scope: bool,
    callback_port: Option<u16>,
    identity_headers: bool,
    disable_http2: bool,
    headers: Vec<Variable>,
    client_secret: String,
}

impl Settings {
    pub(super) fn validate(&self, client_id: &str, skip_auth: bool) -> Result<(), String> {
        if self.no_scope && (!self.scopes.is_empty() || skip_auth) {
            return Err(
                "Requesting no scopes requires signing in now without explicit scopes.".into(),
            );
        }
        if self.callback_port == Some(0) || (skip_auth && self.callback_port.is_some()) {
            return Err("Use a callback port from 1 to 65535 when signing in now.".into());
        }
        if self.scopes.iter().any(|scope| {
            scope.is_empty() || scope.chars().any(|c| c.is_whitespace() || c.is_control())
        }) {
            return Err("Enter one OAuth scope per line.".into());
        }
        if !self.resource.is_empty()
            && !tauri::Url::parse(&self.resource).is_ok_and(|url| {
                url.has_host()
                    && url.fragment().is_none()
                    && url.username().is_empty()
                    && url.password().is_none()
            })
        {
            return Err(
                "Use an absolute resource URI with a host and no fragment or credentials.".into(),
            );
        }
        if self.metadata.contains(char::is_control)
            || self.resource.contains(char::is_control)
            || (self.metadata.contains("://")
                && !tauri::Url::parse(&self.metadata).is_ok_and(|url| {
                    matches!(url.scheme(), "http" | "https")
                        && url.has_host()
                        && url.username().is_empty()
                        && url.password().is_none()
                }))
        {
            return Err("Enter a metadata file path or HTTP(S) URL without credentials.".into());
        }
        if !self.client_secret.is_empty()
            && (client_id.trim().is_empty() || self.client_secret.contains(char::is_control))
        {
            return Err("Provide a client ID and a single-line client secret.".into());
        }
        let mut keys = HashSet::new();
        for header in &self.headers {
            if header.key.is_empty()
                || !header
                    .key
                    .bytes()
                    .all(|c| c.is_ascii_alphanumeric() || matches!(c, b'-' | b'_'))
                || !keys.insert(header.key.to_ascii_lowercase())
                || header.value.trim().is_empty()
                || header.value.contains(char::is_control)
            {
                return Err(
                    "Use unique HTTP header names and non-empty, single-line values.".into(),
                );
            }
        }
        Ok(())
    }
}

pub(super) fn register(input: &Input) -> Result<(), String> {
    let settings = &input.remote;
    let options = commands::McpRemote {
        skip_auth: input.skip_auth,
        client_id: &input.client_id,
        metadata: &settings.metadata,
        resource: &settings.resource,
        scopes: &settings.scopes,
        no_scope: settings.no_scope,
        callback_port: settings.callback_port,
        identity_headers: settings.identity_headers,
        disable_http2: settings.disable_http2,
        header_names: settings
            .headers
            .iter()
            .map(|header| header.key.as_str())
            .collect(),
    };
    let mut secrets: Vec<_> = settings
        .headers
        .iter()
        .map(|header| (commands::mcp_header_key(&header.key), header.value.as_str()))
        .collect();
    if !settings.client_secret.is_empty() {
        secrets.push(("client_secret".into(), &settings.client_secret));
    }
    let name = &input.name;
    register_with_secrets(
        &secrets,
        |key, value| gateway::create_secret(name, key, value),
        |key| gateway::remove_secret(name, key),
        || gateway::add_url(name, &input.url, Some(&options)),
    )
}

// sbx may need the credentials during discovery. Only undo successful creates:
// a failed write may mean the user already owns that key.
fn register_with_secrets(
    secrets: &[(String, &str)],
    create: impl Fn(&str, &str) -> Result<(), String>,
    remove: impl Fn(&str) -> Result<(), String>,
    add: impl FnOnce() -> Result<(), String>,
) -> Result<(), String> {
    let mut created = Vec::new();
    let result = secrets
        .iter()
        .try_for_each(|(key, value)| {
            create(key, value)?;
            created.push(key.as_str());
            Ok(())
        })
        .and_then(|()| add());
    if let Err(error) = result {
        let failures = created
            .into_iter()
            .filter(|key| remove(key).is_err())
            .count();
        if failures > 0 {
            return Err(format!(
                "{error} Couldn’t remove {failures} new MCP secret(s). Check the Docker secret store."
            ));
        }
        return Err(error);
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::cell::RefCell;

    #[test]
    fn rollback_preserves_existing_secrets_and_cleans_up_after_failed_add() {
        let secrets = [("one".into(), "value"), ("two".into(), "value")];
        for conflict in [true, false] {
            let removed = RefCell::new(Vec::new());
            let result = register_with_secrets(
                &secrets,
                |key, _| {
                    if conflict && key == "two" {
                        Err("exists".into())
                    } else {
                        Ok(())
                    }
                },
                |key| {
                    removed.borrow_mut().push(key.to_string());
                    Ok(())
                },
                || Err("add failed".into()),
            );
            assert!(result.is_err());
            assert_eq!(
                removed.into_inner(),
                if conflict {
                    vec!["one"]
                } else {
                    vec!["one", "two"]
                }
            );
        }
    }

    #[test]
    fn rejects_conflicts_and_header_injection_before_storing_anything() {
        let mut settings = Settings {
            scopes: vec!["read".into()],
            no_scope: true,
            ..Default::default()
        };
        assert!(settings.validate("", false).is_err());
        settings.no_scope = false;
        settings.headers.push(Variable {
            key: "Authorization".into(),
            value: "private\r\nother: value".into(),
        });
        assert!(settings.validate("", false).is_err());
        settings.headers[0].value = "Bearer private".into();
        assert!(settings.validate("", false).is_ok());
        settings.headers.push(Variable {
            key: "authorization".into(),
            value: "another".into(),
        });
        assert!(settings.validate("", false).is_err());
    }
}
