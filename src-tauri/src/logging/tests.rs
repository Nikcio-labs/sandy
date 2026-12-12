// Tests may unwrap/expect freely — a panic is exactly the failure mode we want.
#[allow(unused_imports)]
use super::{
    LogFile, REDACTED, civil_from_days, clear_log, failure_body, file_line, log_path, redact_args,
    redact_setting_values, redact_text, rfc3339_now, withholds_output,
};
use std::io::Write;
use tauri_plugin_log::log;

fn parse(line: &str) -> serde_json::Value {
    serde_json::from_str(line).unwrap_or_else(|e| panic!("line is JSON: {e} in {line:.100}"))
}

/// A fresh directory per test: the log tests run in parallel and each one
/// writes its own `sandy-debug.log`.
fn temp_log_dir(tag: &str) -> std::path::PathBuf {
    let dir = std::env::temp_dir().join(format!("sandy-log-{}-{tag}", std::process::id()));
    let _ = std::fs::remove_dir_all(&dir);
    std::fs::create_dir_all(&dir).unwrap();
    dir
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

/// The append handle opened before the clear must keep working afterwards, and
/// the new entry must be visible through the path the viewer reads rather than
/// an unlinked file.
#[test]
fn clear_log_keeps_the_writer_and_later_entries_visible() {
    let dir = temp_log_dir("clear-visible");
    let mut writer = LogFile::open(&dir).unwrap();
    writer.write_all(b"entry one\n").unwrap();

    clear_log(&dir).unwrap();
    let path = log_path(&dir);
    // Clearing is immediate: the path survives and reads as empty.
    assert!(path.exists(), "clear must not unlink the log file");
    assert_eq!(std::fs::read_to_string(&path).unwrap(), "");

    writer.write_all(b"entry two (after clear)\n").unwrap();
    assert_eq!(
        std::fs::read_to_string(&path).unwrap(),
        "entry two (after clear)\n"
    );

    let _ = std::fs::remove_dir_all(&dir);
}

/// Rotation follows the length of the file, not a count cached in memory: after
/// a clear the writer has the whole cap again, so the records written since the
/// clear survive instead of being rotated away almost immediately.
#[test]
fn clearing_restores_the_whole_rotation_cap() {
    let dir = temp_log_dir("clear-cap");
    let mut writer = LogFile::with_cap(&dir, 100).unwrap();
    writer.write_all(&[b'a'; 90]).unwrap();

    clear_log(&dir).unwrap();
    writer.write_all(b"post-clear one\n").unwrap();
    writer.write_all(b"post-clear two\n").unwrap();

    assert_eq!(
        std::fs::read_to_string(log_path(&dir)).unwrap(),
        "post-clear one\npost-clear two\n"
    );

    let _ = std::fs::remove_dir_all(&dir);
}

#[test]
fn the_log_stays_within_its_cap_by_dropping_the_oldest_records() {
    let dir = temp_log_dir("cap");
    let mut writer = LogFile::with_cap(&dir, 100).unwrap();
    writer.write_all(&[b'a'; 90]).unwrap();
    writer.write_all(&[b'b'; 90]).unwrap();

    assert_eq!(
        std::fs::read_to_string(log_path(&dir)).unwrap(),
        "b".repeat(90)
    );

    let _ = std::fs::remove_dir_all(&dir);
}

#[test]
fn a_log_that_reached_the_cap_in_an_earlier_session_starts_over() {
    let dir = temp_log_dir("full");
    std::fs::write(log_path(&dir), vec![b'x'; 100]).unwrap();

    let _writer = LogFile::with_cap(&dir, 100).unwrap();

    assert_eq!(std::fs::read_to_string(log_path(&dir)).unwrap(), "");

    let _ = std::fs::remove_dir_all(&dir);
}

#[test]
fn clearing_a_missing_log_succeeds_and_creates_nothing() {
    let dir = temp_log_dir("missing");
    clear_log(&dir).unwrap();
    assert!(!log_path(&dir).exists());

    let _ = std::fs::remove_dir_all(&dir);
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
fn failure_bodies_do_not_echo_withheld_or_value_bearing_stdout() {
    assert_eq!(
        failure_body(&["secret", "ls", "--json"], "", r#"{"secrets":[]}"#),
        super::WITHHELD
    );
    let settings = failure_body(
        &["settings", "ls", "--json"],
        "",
        r#"[{"key":"proxy","value":"http://p:1"}]"#,
    );
    assert!(!settings.contains("http://p:1"), "{settings}");
    // A CLI diagnostic on stderr is still the failure body, and keys stay
    // readable while values are redacted.
    let stderr = failure_body(
        &["settings", "get", "proxy", "--json"],
        r#"{"key":"proxy","value":"http://p:1"}"#,
        "",
    );
    assert!(!stderr.contains("http://p:1"), "{stderr}");
    assert!(stderr.contains("\"proxy\""), "{stderr}");
    // Ordinary commands keep their stdout fallback.
    assert_eq!(
        failure_body(&["ls", "--json"], "", "partial listing\n"),
        "partial listing"
    );
}

#[test]
fn settings_json_values_are_redacted_but_keys_and_defaults_survive() {
    let listing = redact_setting_values(
        r#"[{"key":"proxy","type":"string","default":null,"value":"http://p:1"},
            {"key":"kit.allowedSources","type":"json","value":["github.com/a/b"]}]"#,
    );
    assert!(!listing.contains("http://p:1"), "{listing}");
    assert!(listing.contains("\"proxy\""), "{listing}");
    assert!(!listing.contains("github.com/a/b"), "{listing}");
    let record = redact_setting_values(r#"{"key":"k","value":true,"source":"user"}"#);
    assert!(record.contains(r#""value":"[redacted]""#), "{record}");
    // Non-JSON output (a failure path) passes through untouched.
    assert_eq!(redact_setting_values("not json"), "not json");
}
