//! Shared diagnostic log file owned by Sandy.
//!
//! `tauri-plugin-log`'s built-in `TargetKind::Folder` keeps a private file
//! handle and size counter inside `RotatingFile`. Removing the file behind its
//! back leaves it writing to an unlinked inode (Unix) or delete-pending handle
//! (Windows) until a 10 MiB rotation reopens the path, hiding all new records
//! from Settings → Advanced.
//!
//! Owning the handle here lets the logger target and `clear_debug_log` share
//! one synchronized `File`: clearing truncates in place without orphaning the
//! descriptor, rotation stays accurate, and external deletions are detected
//! and reopened on the next write.

use std::fs::{File, OpenOptions};
use std::io::{self, Seek, SeekFrom, Write};
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};

use tauri_plugin_log::fern;

use super::file_line;

/// Maximum size of the diagnostic log file before it wraps to keep the newest
/// records.
pub(crate) const MAX_LOG_BYTES: u64 = 10 * 1024 * 1024;

pub(crate) struct DiagnosticLogFile {
    path: PathBuf,
    cap: u64,
    handle: Mutex<Option<File>>,
}

impl DiagnosticLogFile {
    /// Open or create the diagnostic log file at `path`. If an existing file
    /// already exceeds `cap`, it is truncated before the first write.
    pub(crate) fn open(path: PathBuf, cap: u64) -> io::Result<Arc<Self>> {
        let mut file = open_writable(&path)?;
        if file.metadata()?.len() > cap {
            file.set_len(0)?;
            file.seek(SeekFrom::Start(0))?;
        }
        Ok(Arc::new(Self {
            path,
            cap,
            handle: Mutex::new(Some(file)),
        }))
    }

    /// Build a `fern::Dispatch` that formats each record as a single JSON line
    /// and writes the complete record plus trailing newline atomically under
    /// the shared mutex.
    pub(crate) fn dispatch(self: &Arc<Self>) -> fern::Dispatch {
        let sink = Arc::clone(self);
        fern::Dispatch::new().chain(fern::Output::call(move |record| {
            let line = file_line(record.level(), record.target(), &record.args().to_string());
            if !line.is_empty() {
                let _ = sink.write_record(&line);
            }
        }))
    }

    /// Append one pre-formatted JSON line (adding a trailing `\n`) as a single
    /// atomic locked write, truncating first if appending would exceed `cap`.
    pub(crate) fn write_record(&self, line: &str) -> io::Result<()> {
        let mut guard = self
            .handle
            .lock()
            .unwrap_or_else(std::sync::PoisonError::into_inner);
        let file = ensure_open(&self.path, &mut guard)?;
        let record_len = (line.len() + 1) as u64;
        let current_len = file.metadata()?.len();
        if current_len > 0 && current_len.saturating_add(record_len) > self.cap {
            file.set_len(0)?;
            file.seek(SeekFrom::Start(0))?;
        } else {
            file.seek(SeekFrom::End(0))?;
        }
        let mut buffer = String::with_capacity(line.len() + 1);
        buffer.push_str(line);
        buffer.push('\n');
        file.write_all(buffer.as_bytes())?;
        file.flush()
    }

    /// Clear the diagnostic log in place under the same mutex used for writes,
    /// keeping the shared handle attached so subsequent records stay visible.
    pub(crate) fn clear(&self) -> Result<(), String> {
        let mut guard = self
            .handle
            .lock()
            .unwrap_or_else(std::sync::PoisonError::into_inner);
        if let Some(file) = guard.as_mut() {
            if matches_path(file, &self.path) {
                return truncate_handle(file, &self.path);
            }
            *guard = None;
        }
        clear_path(&self.path)
    }
}

/// Truncate an existing log file at `path` when no managed handle is active.
/// A missing file is already empty.
pub(crate) fn clear_path(path: &Path) -> Result<(), String> {
    match OpenOptions::new().write(true).open(path) {
        Ok(mut file) => truncate_handle(&mut file, path),
        Err(error) if error.kind() == io::ErrorKind::NotFound => Ok(()),
        Err(error) => Err(format!("Cannot clear {}: {error}", path.display())),
    }
}

fn truncate_handle(file: &mut File, path: &Path) -> Result<(), String> {
    file.set_len(0)
        .and_then(|()| file.seek(SeekFrom::Start(0)))
        .and_then(|_| file.flush())
        .map_err(|error| format!("Cannot clear {}: {error}", path.display()))
}

fn open_writable(path: &Path) -> io::Result<File> {
    if let Some(parent) = path.parent() {
        std::fs::create_dir_all(parent)?;
    }
    // Open with `.write(true)` without `.append(true)`: on Windows,
    // `append(true)` omits `FILE_WRITE_DATA`, causing `set_len(0)` to fail
    // with `ERROR_ACCESS_DENIED`. Seeking under the mutex gives identical
    // append + truncate semantics on every platform.
    OpenOptions::new()
        .create(true)
        .write(true)
        .truncate(false)
        .open(path)
}

fn ensure_open<'a>(path: &Path, slot: &'a mut Option<File>) -> io::Result<&'a mut File> {
    let still_attached = slot.as_ref().is_some_and(|file| matches_path(file, path));
    if !still_attached {
        *slot = Some(open_writable(path)?);
    }
    match slot.as_mut() {
        Some(file) => Ok(file),
        None => Err(io::Error::other("diagnostic log handle unavailable")),
    }
}

/// Returns true when `file` still points to the file currently at `path`.
/// Detects external unlinks or replacements (for example when the user deletes
/// the file from the file manager) so the next write reopens it cleanly.
#[cfg(unix)]
fn matches_path(file: &File, path: &Path) -> bool {
    use std::os::unix::fs::MetadataExt;
    let Ok(open_meta) = file.metadata() else {
        return false;
    };
    let Ok(path_meta) = std::fs::metadata(path) else {
        return false;
    };
    open_meta.dev() == path_meta.dev() && open_meta.ino() == path_meta.ino()
}

#[cfg(not(unix))]
fn matches_path(_file: &File, path: &Path) -> bool {
    path.exists()
}
