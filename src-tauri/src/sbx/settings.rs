//! Sandbox settings: read, set, and unset `sbx` user settings.
//!
//! Keys, types, defaults, sources, and restart requirements always
//! come from the installed CLI, never from a Sandy-maintained key list.

use sandy_external::sbx::{commands, wire};
use serde::Serialize;

/// One record from `sbx settings ls --json`.
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SettingRecord {
    pub key: String,
    #[serde(rename = "type")]
    pub setting_type: String,
    pub description: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub default: Option<serde_json::Value>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub value: Option<serde_json::Value>,
    pub source: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub env_var: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub requires_restart: Option<bool>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub options: Option<Vec<String>>,
    /// Present when the CLI could not read this setting (e.g. an
    /// administrator-managed key): the value is unknown, not false.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub error: Option<String>,
}

impl TryFrom<wire::SettingEntry> for SettingRecord {
    type Error = String;

    fn try_from(entry: wire::SettingEntry) -> Result<Self, String> {
        let key = entry
            .key
            .ok_or_else(|| "setting record without a key".to_string())?;
        Ok(Self {
            key,
            setting_type: entry.setting_type.unwrap_or_else(|| "string".into()),
            description: entry.description.unwrap_or_default(),
            default: entry.default,
            value: entry.value,
            source: entry.source.unwrap_or_else(|| "default".into()),
            env_var: entry.env_var,
            requires_restart: entry.requires_restart,
            options: entry.options,
            error: entry.error,
        })
    }
}

pub fn list_settings() -> Result<Vec<SettingRecord>, String> {
    let command = commands::settings_list();
    let out = crate::sbx::run_capture(&command.arg_refs())?;
    let parsed: Vec<wire::SettingEntry> = serde_json::from_str(&out)
        .map_err(|e| format!("sbx settings ls --json did not return JSON: {e}"))?;
    // Field-by-field mapping (rather than a wholesale deserialize) keeps one
    // unusual record from hiding every other setting.
    let records = parsed
        .into_iter()
        .map(SettingRecord::try_from)
        .collect::<Result<Vec<_>, String>>()?;
    records
        .iter()
        .all(|record| !record.key.is_empty())
        .then_some(records)
        .ok_or_else(|| "sbx returned an empty setting key".to_string())
}

/// Set a user override. `value_json` is the raw JSON text of the value; the
/// CLI parses it according to the setting's own type.
pub fn set_setting(key: &str, value_json: &str) -> Result<String, String> {
    // One CLI argument per side of the pair: keys and values are passed as
    // arguments, never through a shell.
    let command = commands::settings_set(key, value_json);
    crate::sbx::run_capture(&command.arg_refs())
}

pub fn unset_setting(key: &str) -> Result<String, String> {
    let command = commands::settings_unset(key);
    crate::sbx::run_capture(&command.arg_refs())
}

#[cfg(test)]
#[allow(clippy::expect_used, clippy::unwrap_used)]
mod tests {
    use super::SettingRecord;
    use sandy_external::sbx::wire;

    fn map(value: serde_json::Value) -> Result<SettingRecord, String> {
        let entry: wire::SettingEntry = serde_json::from_value(value).expect("setting fixture");
        SettingRecord::try_from(entry)
    }

    #[test]
    fn wire_record_maps_into_the_domain_shape() {
        let record = map(serde_json::json!({
            "key": "clipboard.imagePaste",
            "type": "boolean",
            "description": "Paste images",
            "default": false,
            "value": true,
            "source": "user",
            "env_var": "SBX_PASTE",
            "requires_restart": true,
            "options": ["true", "false"],
            "error": null
        }))
        .expect("valid setting maps");
        assert_eq!(record.key, "clipboard.imagePaste");
        assert_eq!(record.setting_type, "boolean");
        assert_eq!(record.description, "Paste images");
        assert_eq!(record.default, Some(serde_json::json!(false)));
        assert_eq!(record.value, Some(serde_json::json!(true)));
        assert_eq!(record.source, "user");
        assert_eq!(record.env_var.as_deref(), Some("SBX_PASTE"));
        assert_eq!(record.requires_restart, Some(true));
        let ipc = serde_json::to_value(&record).unwrap();
        assert_eq!(ipc["envVar"], "SBX_PASTE");
        assert_eq!(ipc["requiresRestart"], true);
        assert_eq!(
            record.options,
            Some(vec!["true".to_string(), "false".to_string()])
        );
        assert_eq!(record.error, None);
    }

    #[test]
    fn absent_optional_fields_get_the_documented_defaults() {
        let record = map(serde_json::json!({"key": "proxy"})).expect("minimal setting maps");
        assert_eq!(record.key, "proxy");
        assert_eq!(record.setting_type, "string");
        assert_eq!(record.description, "");
        assert_eq!(record.default, None);
        assert_eq!(record.value, None);
        assert_eq!(record.source, "default");
        assert_eq!(record.env_var, None);
        assert_eq!(record.requires_restart, None);
        assert_eq!(record.options, None);
        assert_eq!(record.error, None);
    }

    #[test]
    fn explicit_null_is_preserved_but_missing_key_is_an_error() {
        let record =
            map(serde_json::json!({"key": "proxy", "default": null})).expect("null default maps");
        assert_eq!(record.default, Some(serde_json::Value::Null));

        assert_eq!(
            map(serde_json::json!({"value": true}))
                .err()
                .expect("missing key fails"),
            "setting record without a key"
        );
    }
}
