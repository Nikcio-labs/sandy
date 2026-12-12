// Tests may unwrap/expect freely — a panic is exactly the failure mode we want.
#[allow(unused_imports)]
use super::{
    REDACTED, civil_from_days, file_line, log_path, redact_args, redact_setting_values,
    redact_text, rfc3339_now, withholds_output,
};
use tauri_plugin_log::log;

fn parse(line: &str) -> serde_json::Value {
    serde_json::from_str(line).unwrap_or_else(|e| panic!("line is JSON: {e} in {line:.100}"))
}

#[test]
fn timestamp_is_rfc3339_utc() {
    let stamp = rfc3339_now();
    // 2026-10-18T12:34:56.789Z — fixed-width, UTC suffix.
    assert_eq!(stamp.len(), 24, "{stamp}");
    assert_eq!(&stamp[4..5], "-");
    assert_eq!(&stamp[7..8], "-");
    assert_eq!(&stamp[10..11], "T");
    assert_eq!(&stamp[13..14], ":");
    assert_eq!(&stamp[16..17], ":");
    assert_eq!(&stamp[19..20], ".");
    assert!(stamp.ends_with('Z'), "{stamp}");
}

#[test]
fn civil_dates_match_known_days() {
    // Day 0 is 1970-01-01.
    assert_eq!(civil_from_days(0), (1970, 1, 1));
    assert_eq!(civil_from_days(1), (1970, 1, 2));
    assert_eq!(civil_from_days(31), (1970, 2, 1));
    // 2024-02-29 (leap day) is 19782 days after the epoch.
    assert_eq!(civil_from_days(19_782), (2024, 2, 29));
    // 2000-02-29, the century leap rule, is 11016 days after the epoch.
    assert_eq!(civil_from_days(11_016), (2000, 2, 29));
}

#[test]
fn file_lines_are_json_with_level_and_target() {
    let value = parse(&file_line(log::Level::Info, "cli", "sbx ls --json"));
    assert!(value["timestamp"].as_str().unwrap().ends_with('Z'));
    assert_eq!(value["kind"], "cli");
    assert_eq!(value["summary"], "sbx ls --json");
    // Informational records carry no outcome field.
    assert!(value.get("outcome").is_none());
}

#[test]
fn error_records_carry_the_error_outcome() {
    let value = parse(&file_line(log::Level::Error, "cli", "sbx up failed\nboom"));
    assert_eq!(value["outcome"], "error");
}

#[test]
fn multi_line_messages_split_summary_from_detail() {
    let value = parse(&file_line(
        log::Level::Error,
        "http",
        "GET https://x\nrate limited",
    ));
    assert_eq!(value["summary"], "GET https://x");
    assert_eq!(value["detail"], "rate limited");
}

#[test]
fn parts_are_sanitized_and_bounded() {
    let noisy = format!("sbx huge\nstart\u{7}mid\u{0}{}", "x".repeat(10_000));
    let line = file_line(log::Level::Error, "cli", &noisy);
    assert!(!line.contains('\u{7}'));
    assert!(!line.contains('\u{0}'));
    let value = parse(&line);
    let detail = value["detail"].as_str().unwrap();
    assert!(detail.starts_with('…'), "kept the tail: {detail}");
    assert!(detail.len() < 4_200, "detail bounded, got {}", detail.len());
    assert!(line.len() < 8_000, "line stays small, got {}", line.len());
}

#[test]
fn settings_set_value_is_redacted_from_the_command_line() {
    let args = ["settings", "set", "proxy", "http://p:1"];
    assert_eq!(
        redact_args(&args),
        vec!["settings", "set", "proxy", REDACTED]
    );
    // Other commands keep their arguments: secret names and selectors are
    // not sensitive, and secret values never appear in argv at all.
    assert_eq!(
        redact_args(&["secret", "set", "github", "-f", "--sandbox", "box"]),
        vec!["secret", "set", "github", "-f", "--sandbox", "box"]
    );
}

#[test]
fn settings_set_value_is_redacted_from_echoed_output_and_errors() {
    let args = ["settings", "set", "proxy", "http://p:1"];
    let output = redact_text(&args, "proxy = http://p:1\nDone.");
    assert!(!output.contains("http://p:1"), "{output}");
    assert!(output.contains(REDACTED), "{output}");
    let error = redact_text(
        &args,
        "sbx settings set proxy http://p:1 failed (exit 1):\ninvalid value",
    );
    assert!(!error.contains("http://p:1"), "{error}");
    // An empty value would replace every word boundary; leave text alone.
    assert_eq!(
        redact_text(&["settings", "set", "proxy", ""], "untouched"),
        "untouched"
    );
}

#[test]
fn secret_output_is_withheld_but_errors_keep_their_detail() {
    assert!(withholds_output(&["secret", "ls", "--json"]));
    assert!(withholds_output(&["secret", "set", "github", "-f"]));
    assert!(!withholds_output(&["settings", "ls", "--json"]));
    assert!(!withholds_output(&["ls", "--json"]));
}

#[test]
fn settings_list_keeps_only_setting_metadata() {
    let listing = redact_setting_values(
        r#"[{"key":"proxy","type":"string","description":"Proxy URL","default":"http://default","value":"http://p:1","source":"user","env_var":"SBX_PROXY","requires_restart":true,"options":["a","b"],"error":"cannot parse http://p:1"}]"#,
    );
    assert!(!listing.contains("http://p:1"), "{listing}");
    assert!(!listing.contains("http://default"), "{listing}");
    let value = parse(&listing);
    let record = &value[0];
    assert_eq!(record["key"], "proxy");
    assert_eq!(record["type"], "string");
    assert_eq!(record["description"], "Proxy URL");
    assert_eq!(record["source"], "user");
    assert_eq!(record["env_var"], "SBX_PROXY");
    assert_eq!(record["requires_restart"], true);
    for field in ["value", "default", "options", "error"] {
        assert_eq!(record[field], REDACTED, "{field}: {listing}");
    }
}

#[test]
fn settings_record_values_and_errors_are_redacted() {
    let record = redact_setting_values(
        r#"{"key":"k","value":true,"source":"user","error":"cannot parse s3cret"}"#,
    );
    assert!(!record.contains("s3cret"), "{record}");
    let value = parse(&record);
    assert_eq!(value["key"], "k");
    assert_eq!(value["source"], "user");
    assert_eq!(value["value"], REDACTED);
    assert_eq!(value["error"], REDACTED);
}

#[test]
fn settings_get_map_and_scalar_shapes_are_redacted() {
    let indexed = redact_setting_values(r#"{"kit.allowedSources":"s3cret-prefix"}"#);
    assert!(!indexed.contains("s3cret-prefix"), "{indexed}");
    assert_eq!(parse(&indexed)["kit.allowedSources"], REDACTED);
    // The parser also accepts a bare value; it has no metadata to keep.
    assert_eq!(redact_setting_values(r#""s3cret""#), r#""[redacted]""#);
    assert_eq!(redact_setting_values("true"), r#""[redacted]""#);
    // Non-JSON output (a failure path) passes through untouched.
    assert_eq!(redact_setting_values("not json"), "not json");
}

#[test]
fn settings_fields_outside_the_metadata_allow_list_are_redacted() {
    let listing = redact_setting_values(r#"[{"key":"k","newField":"s3cret","value":7}]"#);
    assert!(!listing.contains("s3cret"), "{listing}");
    let value = parse(&listing);
    assert_eq!(value[0]["key"], "k");
    assert_eq!(value[0]["newField"], REDACTED);
    assert_eq!(value[0]["value"], REDACTED);
}
