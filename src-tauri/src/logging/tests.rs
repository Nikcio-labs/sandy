// Tests may unwrap/expect freely — a panic is exactly the failure mode we want.
#[allow(unused_imports)]
use super::{
    DiagnosticLogFile, REDACTED, civil_from_days, clear_path, failure_body, file_line, log_path,
    redact_args, redact_setting_values, redact_text, rfc3339_now, stdout_timestamp,
    withholds_output,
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
fn stdout_timestamp_matches_the_logger_shape() {
    let stamp = stdout_timestamp();
    assert_eq!(stamp.len(), 22, "{stamp}");
    assert_eq!(&stamp[0..1], "[");
    assert_eq!(&stamp[5..6], "-");
    assert_eq!(&stamp[8..9], "-");
    assert_eq!(&stamp[11..13], "][");
    assert_eq!(&stamp[15..16], ":");
    assert_eq!(&stamp[18..19], ":");
    assert!(stamp.ends_with(']'), "{stamp}");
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
    // Other commands keep their arguments: secret names and selectors are not sensitive, and secret values never appear in argv at all.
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
    // A CLI diagnostic on stderr is still the failure body, and keys stay readable while values are redacted.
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

struct TempDir(std::path::PathBuf);

impl TempDir {
    fn new(name: &str) -> Self {
        let dir =
            std::env::temp_dir().join(format!("sandy-log-test-{name}-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&dir).unwrap();
        Self(dir)
    }
}

impl Drop for TempDir {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.0);
    }
}

#[test]
fn clearing_the_log_keeps_subsequent_records_visible() {
    let dir = TempDir::new("clear-visible");
    let path = log_path(&dir.0);
    let log_file = DiagnosticLogFile::open(path.clone(), 4096).unwrap();

    log_file
        .write_record(&file_line(log::Level::Info, "app", "before clear"))
        .unwrap();
    assert!(
        std::fs::read_to_string(&path)
            .unwrap()
            .contains("before clear")
    );

    log_file.clear().unwrap();
    assert_eq!(std::fs::read_to_string(&path).unwrap(), "");

    log_file
        .write_record(&file_line(log::Level::Info, "app", "after clear"))
        .unwrap();
    let contents = std::fs::read_to_string(&path).unwrap();
    assert!(!contents.contains("before clear"), "{contents}");
    assert!(contents.contains("after clear"), "{contents}");
    let lines: Vec<_> = contents.lines().collect();
    assert_eq!(lines.len(), 1);
    assert_eq!(parse(lines[0])["summary"], "after clear");
}

#[test]
fn log_rotates_within_cap_and_preserves_exact_boundary_records() {
    let dir = TempDir::new("cap-boundary");
    let path = log_path(&dir.0);
    // Construct a record and set cap to its exact on-disk size (line + '\n').
    let first = file_line(log::Level::Info, "app", "first");
    let exact_cap = (first.len() + 1) as u64;
    let log_file = DiagnosticLogFile::open(path.clone(), exact_cap).unwrap();

    log_file.write_record(&first).unwrap();
    let contents = std::fs::read_to_string(&path).unwrap();
    assert_eq!(contents, format!("{first}\n"));

    // Writing a second record exceeds exact_cap, so the file resets cleanly and keeps the new record intact (never leaving a bare newline behind).
    let second = file_line(log::Level::Info, "app", "second");
    log_file.write_record(&second).unwrap();
    let contents = std::fs::read_to_string(&path).unwrap();
    assert_eq!(contents, format!("{second}\n"));
}

#[test]
fn fern_dispatch_writes_complete_json_records_atomically() {
    let dir = TempDir::new("fern-dispatch");
    let path = log_path(&dir.0);
    // Size cap to hold one JSON record cleanly; a split write of line + "\n" would truncate away the record that was just written.
    let sample = file_line(log::Level::Info, "app", "boundary");
    let log_file = DiagnosticLogFile::open(path.clone(), (sample.len() + 1) as u64).unwrap();
    let (_, logger) = log_file.dispatch().into_log();

    let record = log::Record::builder()
        .args(format_args!("boundary"))
        .level(log::Level::Info)
        .target("app")
        .build();
    logger.log(&record);

    let contents = std::fs::read_to_string(&path).unwrap();
    let lines: Vec<_> = contents.lines().collect();
    assert_eq!(lines.len(), 1, "expected 1 intact line, got: {contents:?}");
    assert_eq!(parse(lines[0])["summary"], "boundary");
}

#[test]
fn externally_deleted_log_file_reopens_on_next_write() {
    let dir = TempDir::new("external-delete");
    let path = log_path(&dir.0);
    let log_file = DiagnosticLogFile::open(path.clone(), 4096).unwrap();

    log_file
        .write_record(&file_line(log::Level::Info, "app", "before delete"))
        .unwrap();
    std::fs::remove_file(&path).unwrap();

    log_file
        .write_record(&file_line(log::Level::Info, "app", "after delete"))
        .unwrap();
    let contents = std::fs::read_to_string(&path).unwrap();
    assert!(contents.contains("after delete"), "{contents}");
}

#[test]
fn oversized_existing_log_resets_on_open_and_clear_path_tolerates_missing() {
    let dir = TempDir::new("oversized-open");
    let path = log_path(&dir.0);
    clear_path(&path).unwrap();

    std::fs::write(&path, "x".repeat(512)).unwrap();
    let log_file = DiagnosticLogFile::open(path.clone(), 128).unwrap();
    assert_eq!(std::fs::read_to_string(&path).unwrap(), "");
    log_file
        .write_record(&file_line(log::Level::Info, "app", "fresh"))
        .unwrap();
    assert!(std::fs::read_to_string(&path).unwrap().contains("fresh"));
}
