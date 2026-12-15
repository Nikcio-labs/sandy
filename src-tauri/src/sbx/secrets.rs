//! Secrets: list and set `sbx`-stored credentials (`sbx secret`).
//!
//! Names, scopes, and presence always come from the CLI's `secret ls --json`
//! output — Sandy maintains no service list. Secret values are write-only:
//! the CLI reports only masked previews (`"(stored)"`, `"abc1****"`), and
//! Sandy never reads or logs a stored value.

use sandy_external::sbx::{commands, wire};
use serde::Serialize;

/// Where the CLI scopes one secret. `host-only` belongs to registry
/// credentials and is never a sandbox name; passing it as one sends a
/// service-secret mutation to a sandbox that does not exist.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum SecretScopeKind {
    Global,
    HostOnly,
    Sandbox,
}

impl SecretScopeKind {
    /// The catch-all is a sandbox name on purpose: only a service secret can
    /// reach a mutation, and a service secret's scope is `global` or a sandbox
    /// name by definition. Registry credentials never get that far.
    fn of(scope: &str) -> Self {
        match scope {
            "global" => Self::Global,
            "host-only" => Self::HostOnly,
            _ => Self::Sandbox,
        }
    }
}

/// One secret from `sbx secret ls --json`, including registry pull
/// credentials. `scope` is `global`, `host-only`, or a sandbox name; `secret`
/// is the CLI's masked preview of the stored value.
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SecretRecord {
    pub scope: String,
    pub scope_kind: SecretScopeKind,
    #[serde(rename = "type")]
    pub secret_type: String,
    pub name: String,
    pub secret: String,
}

/// The parsed `secret ls --json` payload. `shadowedServices` names services
/// whose stored value is ignored at runtime (e.g. an OAuth token wins over an
/// API key); `envOnlyCount` counts host env vars `sbx secret import` could
/// pick up.
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SecretList {
    pub secrets: Vec<SecretRecord>,
    pub custom_secrets: Vec<CustomSecret>,
    pub shadowed_services: Vec<String>,
    pub env_only_count: u32,
}

// Only display metadata crosses IPC. New CLI fields may contain sensitive data.
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CustomSecret {
    scope: Option<String>,
    environment_variable: Option<String>,
    placeholder: Option<String>,
    targets: Vec<String>,
}

impl From<wire::CustomSecretEntry> for CustomSecret {
    fn from(entry: wire::CustomSecretEntry) -> Self {
        Self {
            scope: entry.scope,
            environment_variable: entry.env,
            placeholder: entry.placeholder,
            targets: entry.targets,
        }
    }
}

impl TryFrom<wire::SecretEntry> for SecretRecord {
    type Error = String;

    fn try_from(entry: wire::SecretEntry) -> Result<Self, String> {
        let required = |name: &str, value: Option<String>| {
            value.ok_or_else(|| format!("secret record without a {name}"))
        };
        let scope = required("scope", entry.scope)?;
        Ok(Self {
            scope_kind: SecretScopeKind::of(&scope),
            scope,
            secret_type: required("type", entry.secret_type)?,
            name: required("name", entry.name)?,
            secret: required("secret", entry.secret)?,
        })
    }
}

impl TryFrom<wire::SecretListReport> for SecretList {
    type Error = String;

    fn try_from(report: wire::SecretListReport) -> Result<Self, String> {
        Ok(Self {
            secrets: report
                .secrets
                .into_iter()
                .map(SecretRecord::try_from)
                .collect::<Result<Vec<_>, String>>()?,
            custom_secrets: report
                .custom_secrets
                .into_iter()
                .map(CustomSecret::from)
                .collect(),
            shadowed_services: report.shadowed_services,
            env_only_count: u32::try_from(report.env_only_count).unwrap_or(0),
        })
    }
}

pub fn list_secrets() -> Result<SecretList, String> {
    let command = commands::secret_list();
    let out = crate::sbx::run_capture_read(&command.arg_refs())?;
    parse_secret_list(&out)
}

fn parse_secret_list(out: &str) -> Result<SecretList, String> {
    let parsed: wire::SecretListReport = serde_json::from_str(out).map_err(|e| {
        format!(
            "could not read sbx secret ls --json output (the CLI may be too old — please upgrade sbx): {e}"
        )
    })?;
    SecretList::try_from(parsed)
}

/// Secret names become positional CLI operands: a name starting with `-`
/// would be reparsed as a flag and reach a different parameter than the one
/// the user typed. Secret names are also not sandbox names: the CLI's own
/// identifier grammar allows `:`, and it reports MCP gateway credentials as
/// `mcp:<server>:header-<header>:endpoint` or `mcp:<server>:client_secret`.
/// Rejecting those would leave real credentials unmanageable in Settings.
///
/// Everything else the CLI's stored identifiers accept (`/`, for nested
/// segments) stays out: it has not appeared in `secret ls` output, and a
/// listed name that fails this rule is surfaced read-only by the UI rather
/// than sent to a CLI that panics on non-identifier operands.
pub(crate) fn validate_secret_name(name: &str) -> Result<(), String> {
    if !name
        .as_bytes()
        .first()
        .is_some_and(u8::is_ascii_alphanumeric)
        || !name
            .bytes()
            .all(|c| c.is_ascii_alphanumeric() || matches!(c, b'.' | b'_' | b'-' | b':'))
    {
        return Err(
            "Invalid secret name: start with a letter or digit and use only letters, digits, '.', '_', '-' and ':'."
                .to_string(),
        );
    }
    Ok(())
}

/// The `type` the CLI reports for a service secret. Registry credentials use
/// `registry` and have their own CLI flags (`--registry`, `--all-sandboxes`)
/// that the service-secret form cannot address.
const SERVICE_SECRET_TYPE: &str = "service";

fn ensure_service_secret(secret_type: &str) -> Result<(), String> {
    if secret_type == SERVICE_SECRET_TYPE {
        return Ok(());
    }
    if secret_type == "registry" {
        return Err(
            "Registry credentials are read-only in Sandy. Manage them in a terminal with \
             `sbx secret set --registry <host> --password-stdin` or \
             `sbx secret rm --registry <host> -f`."
                .to_string(),
        );
    }
    Err(format!(
        "Only service secrets can be changed here (this row is type {secret_type})."
    ))
}

/// The `--sandbox` value a service secret needs, or `None` for global.
/// `host-only` is rejected instead of being forwarded as a sandbox name.
fn service_scope(scope: &str) -> Result<Option<&str>, String> {
    match scope {
        "global" => Ok(None),
        "host-only" => Err(
            "host-only is a registry credential scope, not a sandbox name; manage it with \
             `sbx secret set --registry <host>` in a terminal."
                .to_string(),
        ),
        sandbox => {
            super::lifecycle::validate_sandbox_name(sandbox)?;
            Ok(Some(sandbox))
        }
    }
}

/// Store a new value for one service secret. The value travels over stdin
/// (with a newline so interactive parsers see a complete line): `sbx secret
/// set` accepts it non-interactively, and argv/logging never see the value.
///
/// `-f` skips the CLI's overwrite confirmation, which cannot be answered
/// here: the prompt reads the terminal, not our piped stdin, so storing over
/// an existing secret would always fail with "stdin is not a terminal".
pub fn set_secret(
    secret_type: &str,
    scope: &str,
    name: &str,
    value: &str,
) -> Result<String, String> {
    ensure_service_secret(secret_type)?;
    validate_secret_name(name)?;
    // The value rides one stdin line; embedded line breaks would end it early
    // and feed the remainder to whatever the CLI prompts for next.
    if value.contains(['\n', '\r']) {
        return Err("Secret values cannot contain line breaks".to_string());
    }
    let command = commands::secret_set(name, service_scope(scope)?);
    crate::sbx::run_capture_stdin(&command.arg_refs(), &format!("{value}\n"))
}

pub fn remove_secret(secret_type: &str, scope: &str, name: &str) -> Result<String, String> {
    ensure_service_secret(secret_type)?;
    validate_secret_name(name)?;
    let command = commands::secret_remove(name, service_scope(scope)?);
    crate::sbx::run_capture(&command.arg_refs())
}

#[cfg(test)]
#[allow(clippy::expect_used, clippy::unwrap_used)]
mod tests {
    use super::{
        SecretList, SecretRecord, SecretScopeKind, parse_secret_list, remove_secret, set_secret,
        validate_secret_name,
    };
    use sandy_external::sbx::wire;

    fn report(value: serde_json::Value) -> wire::SecretListReport {
        serde_json::from_value(value).expect("secret report fixture")
    }

    #[test]
    fn secret_names_cannot_escape_their_operand_position() {
        // The CLI's own identifier grammar allows ':' for MCP gateway
        // credentials, both the CLI-reported and Sandy-created shapes.
        assert!(validate_secret_name("github").is_ok());
        assert!(validate_secret_name("my.secret_1-x").is_ok());
        assert!(validate_secret_name("ghcr.io").is_ok());
        assert!(
            validate_secret_name("mcp:verify-7cedf256:header-context7_api_key:endpoint").is_ok()
        );
        assert!(validate_secret_name("mcp:verify-fabed4d5:header-authorization:endpoint").is_ok());
        assert!(validate_secret_name("mcp:acme:client_secret").is_ok());
        assert!(validate_secret_name("mcp:acme:header-x-api-key").is_ok());
        // Leading dashes would be reparsed as CLI flags.
        assert!(validate_secret_name("--sandbox").is_err());
        assert!(validate_secret_name("-f").is_err());
        assert!(validate_secret_name("-").is_err());
        assert!(validate_secret_name("").is_err());
        // Whitespace, control characters, shell metacharacters and non-ASCII
        // make the CLI panic instead of reporting a bad name.
        assert!(validate_secret_name("a b").is_err());
        assert!(validate_secret_name("a\tb").is_err());
        assert!(validate_secret_name("a\nb").is_err());
        assert!(validate_secret_name("a;b").is_err());
        assert!(validate_secret_name("a$b").is_err());
        assert!(validate_secret_name("a\"b").is_err());
        assert!(validate_secret_name("a'b").is_err());
        assert!(validate_secret_name("a|b").is_err());
        assert!(validate_secret_name("é").is_err());
    }

    #[test]
    fn reported_secret_names_pass_validation() {
        let list = SecretList::try_from(report(serde_json::json!({
            "secrets": [
                {
                    "scope": "global",
                    "type": "service",
                    "name": "mcp:verify-7cedf256:header-context7_api_key:endpoint",
                    "secret": "(stored)"
                },
                {
                    "scope": "global",
                    "type": "service",
                    "name": "mcp:verify-fabed4d5:header-authorization:endpoint",
                    "secret": "(stored)"
                }
            ],
            "custom_secrets": [],
            "shadowed_services": [],
            "env_only_count": 1
        })))
        .expect("real secret list report maps");
        for secret in &list.secrets {
            assert!(
                validate_secret_name(&secret.name).is_ok(),
                "CLI-reported name must stay manageable: {}",
                secret.name
            );
        }
    }

    #[test]
    fn wire_records_map_to_the_domain_shape() {
        let list = SecretList::try_from(report(serde_json::json!({
            "secrets": [{
                "scope": "global",
                "type": "service",
                "name": "zeldoc",
                "secret": "(stored)"
            }],
            "custom_secrets": [{"env": "SERVICE_KEY", "targets": ["example.org", 42], "value": "private"}],
            "shadowed_services": ["oauth", 7],
            "env_only_count": 8
        })))
        .expect("valid report maps");
        assert_eq!(list.secrets.len(), 1);
        assert_eq!(list.secrets[0].scope, "global");
        assert_eq!(list.secrets[0].scope_kind, SecretScopeKind::Global);
        assert_eq!(list.secrets[0].secret_type, "service");
        assert_eq!(list.secrets[0].name, "zeldoc");
        assert_eq!(list.secrets[0].secret, "(stored)");
        assert_eq!(list.custom_secrets.len(), 1);
        let custom = serde_json::to_value(&list.custom_secrets[0]).unwrap();
        assert_eq!(custom["environmentVariable"], "SERVICE_KEY");
        assert_eq!(custom["targets"], serde_json::json!(["example.org"]));
        assert!(custom.get("value").is_none());
        assert_eq!(list.shadowed_services, ["oauth"]);
        assert_eq!(list.env_only_count, 8);
    }

    #[test]
    fn missing_secret_fields_name_the_record_problem() {
        let err = SecretList::try_from(report(serde_json::json!({
            "secrets": [{"scope": "global", "name": "github"}]
        })))
        .err()
        .expect("missing type fails");
        assert_eq!(err, "secret record without a type");

        let err = SecretRecord::try_from(wire::SecretEntry::default())
            .err()
            .expect("empty record fails");
        assert_eq!(err, "secret record without a scope");
    }

    #[test]
    fn registry_scopes_are_typed_and_host_only_is_not_a_sandbox() {
        let list = SecretList::try_from(report(serde_json::json!({
            "secrets": [
                {"scope": "host-only", "type": "registry", "name": "ghcr.io", "secret": "****"},
                {"scope": "global", "type": "registry", "name": "example.io", "secret": "****"},
                {"scope": "boxbox", "type": "registry", "name": "example.io", "secret": "****"}
            ]
        })))
        .expect("registry rows map");

        assert_eq!(list.secrets[0].scope_kind, SecretScopeKind::HostOnly);
        assert_eq!(list.secrets[0].secret_type, "registry");
        assert_eq!(list.secrets[1].scope_kind, SecretScopeKind::Global);
        assert_eq!(list.secrets[2].scope_kind, SecretScopeKind::Sandbox);
        assert_eq!(
            serde_json::to_value(&list.secrets[0]).unwrap()["scopeKind"],
            "hostOnly"
        );
    }

    #[test]
    fn registry_credentials_cannot_be_changed_through_the_service_form() {
        for (secret_type, scope) in [
            ("registry", "host-only"),
            ("registry", "global"),
            ("registry", "boxbox"),
            ("service", "host-only"),
        ] {
            let err = set_secret(secret_type, scope, "ghcr.io", "hunter2")
                .expect_err("rejected before any CLI run");
            assert!(
                err.contains("read-only") || err.contains("not a sandbox name"),
                "{secret_type}/{scope}: {err}"
            );
            let err = remove_secret(secret_type, scope, "ghcr.io")
                .expect_err("rejected before any CLI run");
            assert!(
                err.contains("read-only") || err.contains("not a sandbox name"),
                "{secret_type}/{scope}: {err}"
            );
        }
    }

    #[test]
    fn absent_secret_arrays_degrade_to_empty_lists() {
        for payload in ["{}", "{\"secrets\": \"not-an-array\"}"] {
            let list = parse_secret_list(payload).expect("empty report maps");
            assert!(list.secrets.is_empty());
            assert!(list.custom_secrets.is_empty());
            assert!(list.shadowed_services.is_empty());
            assert_eq!(list.env_only_count, 0);
        }
    }

    #[test]
    fn wrong_shaped_secret_report_is_an_error_not_an_empty_list() {
        for payload in ["[]", "null", "42", "\"oops\""] {
            let result = parse_secret_list(payload);
            assert!(
                result.is_err(),
                "{payload} should be rejected, not mapped to an empty list"
            );
            let err = result.err().unwrap();
            assert!(err.contains("expected a JSON object"), "{payload}: {err}");
        }
    }
}
