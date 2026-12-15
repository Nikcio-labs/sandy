//! Sandbox settings: read, set, and unset `sbx` user settings.
//!
//! Keys, types, defaults, sources, and restart requirements always
//! come from the installed CLI, never from a Sandy-maintained key list.

use sandy_external::sbx::{commands, wire};
use serde::Serialize;
use tauri_plugin_log::log;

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
    let out = crate::sbx::run_capture_read(&command.arg_refs())?;
    let parsed: Vec<wire::SettingEntry> = serde_json::from_str(&out)
        .map_err(|e| format!("sbx settings ls --json did not return JSON: {e}"))?;
    map_settings(parsed)
}

/// Map the CLI payload record by record so one unreadable entry cannot hide
/// the others. A non-empty payload where nothing maps means the CLI changed
/// its schema, not that there are no settings, so that case fails loudly.
fn map_settings(parsed: Vec<wire::SettingEntry>) -> Result<Vec<SettingRecord>, String> {
    let total = parsed.len();
    let records: Vec<SettingRecord> = parsed
        .into_iter()
        .filter_map(|entry| match SettingRecord::try_from(entry) {
            Ok(record) => Some(record),
            Err(error) => {
                log::warn!(target: "app", "Skipping an unreadable sbx setting record: {error}");
                None
            }
        })
        .collect();
    if total > 0 && records.is_empty() {
        return Err(format!(
            "sbx settings ls --json returned {total} entries but none matched the expected schema — the CLI may be too old — please upgrade sbx"
        ));
    }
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
    use super::{SettingRecord, map_settings};
    use sandy_external::sbx::wire;

    fn map(value: serde_json::Value) -> Result<SettingRecord, String> {
        let entry: wire::SettingEntry = serde_json::from_value(value).expect("setting fixture");
        SettingRecord::try_from(entry)
    }

    fn map_payload(payload: serde_json::Value) -> Result<Vec<SettingRecord>, String> {
        let entries: Vec<wire::SettingEntry> =
            serde_json::from_value(payload).expect("settings fixture");
        map_settings(entries)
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

    #[test]
    fn key_less_records_are_skipped_so_the_valid_ones_survive() {
        let records = map_payload(serde_json::json!([
            {"key": "proxy", "value": "http://p"},
            {"value": true},
            {"key": "other"}
        ]))
        .expect("one key-less record must not fail the batch");
        let keys: Vec<&str> = records.iter().map(|record| record.key.as_str()).collect();
        assert_eq!(keys, ["proxy", "other"]);
    }

    #[test]
    fn non_empty_payload_with_no_mappable_record_fails_loudly() {
        let error = map_payload(serde_json::json!([{"value": true}, {"value": false}]))
            .err()
            .expect("all key-less records must fail");
        assert!(error.contains("2 entries but none matched"), "got: {error}");
    }

    #[test]
    fn empty_payload_maps_to_an_empty_list() {
        let records = map_payload(serde_json::json!([])).expect("empty payload succeeds");
        assert!(records.is_empty());
    }
}
