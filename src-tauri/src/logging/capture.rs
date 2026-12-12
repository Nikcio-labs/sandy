//! Test-only capture of what the diagnostic log would contain.
//!
//! `cli_call` and `command_call` hand their messages to the `log` facade, which
//! the Tauri log plugin fans out to the file. Tests assert on secrets not
//! reaching that file, so they need to read the same messages.

use std::sync::{Mutex, Once};

use tauri_plugin_log::log::{self, LevelFilter, Log, Metadata, Record};

static RECORDS: Mutex<Vec<String>> = Mutex::new(Vec::new());
static INSTALL: Once = Once::new();
static LOGGER: Capture = Capture;

struct Capture;

impl Log for Capture {
    fn enabled(&self, _: &Metadata<'_>) -> bool {
        true
    }

    fn log(&self, record: &Record<'_>) {
        if let Ok(mut records) = RECORDS.lock() {
            records.push(record.args().to_string());
        }
    }

    fn flush(&self) {}
}

/// Install the process-wide capture logger. The `log` facade accepts one
/// logger per process, so every test in this binary shares it; tests recover
/// their own messages by their unique payloads.
pub(crate) fn install() {
    INSTALL.call_once(|| {
        let _ = log::set_logger(&LOGGER);
        log::set_max_level(LevelFilter::Trace);
    });
}

/// Every message logged since the process started, joined for substring
/// assertions.
pub(crate) fn messages() -> String {
    RECORDS
        .lock()
        .map(|records| records.join("\n"))
        .unwrap_or_default()
}
