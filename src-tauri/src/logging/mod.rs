//! Application logging. All diagnostics flow through the `log` facade; the
//! Tauri log plugin (registered in `lib.rs`) fans each record out to stdout
//! and to the diagnostic file [Sandy writes itself](file) for Settings →
//! Advanced.
//!
//! The diagnostic file holds one JSON object per line so the frontend viewer
//! can parse entries individually; `file_line` produces those lines.
//!
//! Sensitive values never reach the log: values typed into input fields are
//! redacted and `sbx secret` output is withheld (see [`cli_call`]).

#[cfg(test)]
#[allow(clippy::unwrap_used, clippy::expect_used, clippy::panic)]
mod tests;

#[cfg(test)]
pub(crate) mod capture;

mod file;

pub(crate) use file::LogFile;

use std::path::{Path, PathBuf};

use tauri_plugin_log::log;

/// File name (without extension) of the diagnostic log. The writer, the reader
/// and the clear command share it so they never disagree on the file's
/// location.
const LOG_STEM: &str = "sandy-debug";

pub(crate) fn log_path(root: &Path) -> PathBuf {
    root.join(LOG_STEM).with_extension("log")
}

/// Empty the diagnostic log without unlinking it.
///
/// The viewer reads this path and [`LogFile`] appends to it, so truncating the
/// same file empties what both see; removing it would leave the writer
/// appending to a path the viewer can no longer resolve. The writer reads the
/// length from the file before every write, so the clear also hands it a full
/// rotation cap instead of letting it rotate away the records written after the
/// clear. Both handles come from `std::fs`, which opens files with shared write
/// access on Windows, so truncating while the writer is open works there too.
pub(crate) fn clear_log(root: &Path) -> std::io::Result<()> {
    let path = log_path(root);
    match std::fs::OpenOptions::new()
        .write(true)
        .truncate(true)
        .open(&path)
    {
        Ok(_) => Ok(()),
        // Nothing has been logged yet: the log is already empty.
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(()),
        Err(error) => Err(error),
    }
}

/// One JSON line in the diagnostic log; mirrors `DebugLogEntry` in
/// `src/domain/catalog.ts`.
#[derive(Debug, Clone, serde::Serialize)]
struct LogRecord<'a> {
    /// RFC 3339 UTC timestamp, e.g. `2026-10-18T12:34:56.789Z`.
    timestamp: String,
    /// Log target: `cli`, `http`, `command`, `app`, or a dependency crate name.
    kind: &'a str,
    /// First line of the message.
    summary: String,
    /// Remaining lines, when the message is multi-line.
    #[serde(skip_serializing_if = "Option::is_none")]
    detail: Option<String>,
    /// `error` for error-level records; absent otherwise.
    #[serde(skip_serializing_if = "Option::is_none")]
    outcome: Option<&'static str>,
}

/// Milliseconds since the Unix epoch, formatted as RFC 3339 UTC. The `time`
/// crate is already in the dependency tree via Tauri, but its formatting
/// features are not enabled, so the timestamp is composed from the epoch
/// duration directly (no timezone math beyond the UTC offset of zero).
/// The current time as RFC 3339 UTC, shared with caches that stamp when a
/// payload was fetched.
pub(crate) fn now_rfc3339() -> String {
    rfc3339_now()
}

fn rfc3339_now() -> String {
    let now = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .unwrap_or_default();
    let secs = now.as_secs();
    let millis = now.subsec_millis();
    let days = secs / 86_400;
    let seconds_of_day = secs % 86_400;
    let (year, month, day) = civil_from_days(days as i64);
    format!(
        "{year:04}-{month:02}-{day:02}T{h:02}:{m:02}:{s:02}.{millis:03}Z",
        h = seconds_of_day / 3600,
        m = (seconds_of_day % 3600) / 60,
        s = seconds_of_day % 60,
    )
}

/// Howard Hinnant's days-to-civil algorithm: convert days since the Unix
/// epoch into a (year, month, day) UTC date.
fn civil_from_days(days: i64) -> (i64, u32, u32) {
    let z = days + 719_468;
    let era = z.div_euclid(146_097);
    let doe = z.rem_euclid(146_097);
    let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365;
    let y = yoe + era * 400;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = doy - (153 * mp + 2) / 5 + 1;
    let m = if mp < 10 { mp + 3 } else { mp - 9 };
    (if m <= 2 { y + 1 } else { y }, m as u32, d as u32)
}

/// Serialize one record as a JSON line for the diagnostic file target. The
/// message's first line becomes the summary; the rest becomes the expandable
/// detail shown by the viewer.
pub(crate) fn file_line(level: log::Level, target: &str, message: &str) -> String {
    let (summary, detail) = match message.split_once('\n') {
        Some((summary, detail)) => (sanitize(summary, 400), Some(sanitize(detail, 4000))),
        None => (sanitize(message, 400), None),
    };
    let line = LogRecord {
        timestamp: rfc3339_now(),
        kind: target,
        summary,
        detail,
        outcome: (level == log::Level::Error).then_some("error"),
    };
    // A record that cannot serialize (impossible in practice) is dropped.
    serde_json::to_string(&line).unwrap_or_default()
}

/// Sanitize a message part: control characters (except tab and newline)
/// become spaces, and very long parts are cut to a bounded tail so a chatty
/// command cannot dominate the log.
fn sanitize(text: &str, max_bytes: usize) -> String {
    let cleaned: String = text
        .chars()
        .map(|c| {
            if c == '\n' || c == '\t' || (!c.is_control() && c != '\u{7f}') {
                c
            } else {
                ' '
            }
        })
        .collect();
    let truncated = if cleaned.len() > max_bytes {
        let mut start = cleaned.len() - max_bytes;
        while !cleaned.is_char_boundary(start) {
            start += 1;
        }
        format!("…{}", &cleaned[start..])
    } else {
        cleaned
    };
    truncated.trim().to_string()
}

/// Placeholder written wherever the diagnostic log must not carry a value
/// the user typed into an input field.
pub(crate) const REDACTED: &str = "[redacted]";

/// Replaces the withheld output of commands whose stdout can contain secret
/// material (`sbx secret` reports masked previews plus an opaque
/// `custom_secrets` payload whose schema the CLI owns, so there is nothing
/// to redact against).
const WITHHELD: &str = "(output withheld)";

/// True when the argument list carries a user-typed value: the raw value of
/// `settings set <key> <value>` is the fourth argument. Secret values never
/// reach argv at all — they travel over stdin (see `run_capture_stdin`).
fn carries_input_value(args: &[&str]) -> bool {
    args.len() >= 4 && args[0] == "settings" && args[1] == "set"
}

/// Arguments as they may appear in the log: the value of
/// `settings set <key> <value>` becomes [`REDACTED`].
pub(crate) fn redact_args<'a>(args: &[&'a str]) -> Vec<&'a str> {
    let mut redacted = args.to_vec();
    if carries_input_value(args) {
        redacted[3] = REDACTED;
    }
    redacted
}

/// Copy of CLI output or error text safe for the log: the CLI (or a failure
/// message built from the command line) can echo the `settings set` value
/// back, so every occurrence of it is replaced with [`REDACTED`].
pub(crate) fn redact_text(args: &[&str], text: &str) -> String {
    if carries_input_value(args) && !args[3].is_empty() {
        text.replace(args[3], REDACTED)
    } else {
        text.to_string()
    }
}

/// True when the command's captured output must not reach the log even
/// redacted.
fn withholds_output(args: &[&str]) -> bool {
    args.first() == Some(&"secret")
}

/// Commands whose stdout carries the values set through the Settings page.
fn is_settings_command(args: &[&str]) -> bool {
    args.first() == Some(&"settings")
}

/// Body of a command that exited nonzero. The CLI's stderr is its diagnostic
/// and is used whenever it has any text. With nothing on stderr, stdout is the
/// only body, but for `sbx secret` it is withheld even on success and for
/// `sbx settings` it is the value-bearing listing rather than a diagnostic, so
/// neither may become an error message. Ordinary commands keep the stdout
/// fallback: there it is the CLI's only explanation of the failure.
pub(crate) fn failure_body(args: &[&str], stderr: &str, stdout: &str) -> String {
    let body = if stderr.trim().is_empty() {
        if withholds_output(args) || is_settings_command(args) {
            WITHHELD.to_string()
        } else {
            stdout.trim().to_string()
        }
    } else {
        stderr.trim().to_string()
    };
    if is_settings_command(args) {
        redact_setting_values(&body)
    } else {
        body
    }
}

/// `settings ls/get --json` echoes the values set through the Settings page
/// (API keys, endpoints, ...) back to Sandy. Redact every `value` field in
/// the logged copy; output that does not parse as JSON is a failure path and
/// is left to [`redact_text`].
fn redact_setting_values(text: &str) -> String {
    let Ok(mut json) = serde_json::from_str::<serde_json::Value>(text) else {
        return text.to_string();
    };
    redact_json_field(&mut json, "value");
    json.to_string()
}

fn redact_json_field(json: &mut serde_json::Value, field: &str) {
    match json {
        serde_json::Value::Object(map) => {
            if map.contains_key(field) {
                map.insert(
                    field.to_string(),
                    serde_json::Value::String(REDACTED.into()),
                );
            }
            for value in map.values_mut() {
                redact_json_field(value, field);
            }
        }
        serde_json::Value::Array(items) => {
            for item in items {
                redact_json_field(item, field);
            }
        }
        _ => {}
    }
}

/// Record a CLI invocation and its result. Redacted output and error text
/// become the detail part of the entry; nothing a user typed into an input
/// field, no `sbx secret` success output, and no stdout-derived failure body
/// of a withheld or value-bearing command reaches the log. A `sbx secret`
/// failure's stderr is kept: the CLI reads secret values from stdin, so its
/// errors do not echo them.
pub(crate) fn cli_call(args: &[&str], result: &Result<String, String>) {
    let summary = format!("sbx {}", redact_args(args).join(" "));
    match result {
        Ok(output) if withholds_output(args) => {
            log::info!(target: "cli", "{summary}\n{WITHHELD}")
        }
        Ok(output) => {
            let text = redact_text(args, output);
            let text = if is_settings_command(args) {
                redact_setting_values(&text)
            } else {
                text
            };
            log::info!(target: "cli", "{summary}\n{text}");
        }
        Err(error) => log::error!(target: "cli", "{summary}\n{}", redact_text(args, error)),
    }
}

/// Record a CLI invocation whose result carries a non-string payload: the
/// payload shape is summarized, errors are logged in full.
pub(crate) fn cli_call_with<E>(args: &[&str], result: &Result<impl Sized, E>)
where
    E: std::fmt::Display,
{
    // Redaction keeps the scheme intact if a future caller passes a
    // value-bearing command line.
    let summary = format!("sbx {}", redact_args(args).join(" "));
    match result {
        Ok(_) => log::info!(target: "cli", "{summary}"),
        Err(e) => log::error!(target: "cli", "{summary}\n{e}"),
    }
}

/// Record a Tauri command outcome; error text becomes the detail part.
pub(crate) fn command_call<E>(command: &str, result: &Result<impl Sized, E>)
where
    E: std::fmt::Display,
{
    match result {
        Ok(_) => log::info!(target: "command", "{command}"),
        Err(error) => log::error!(target: "command", "{command}\n{error}"),
    }
}
