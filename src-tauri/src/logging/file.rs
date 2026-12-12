//! The diagnostic log file: the append writer behind Settings → Advanced.

use std::fs::{File, OpenOptions};
use std::io::{self, Write};
use std::path::Path;
use std::sync::{Mutex, PoisonError};

use super::log_path;

/// Rotation cap for the diagnostic log. The viewer holds the whole file in
/// memory, so the cap also bounds what `read_debug_log` returns.
const MAX_BYTES: u64 = 10 * 1024 * 1024;

/// Append handle for the diagnostic log.
///
/// Sandy writes this file itself instead of using the log plugin's file
/// target because Settings can clear it. The plugin keeps its append handle
/// and its byte count private for the life of the process: a clear behind its
/// back either leaves it appending to an unlinked path or, after a truncate,
/// leaves it rotating against the pre-clear length and discarding the records
/// written since. Here the length is read from the file before every write, so
/// a clear through another handle (`clear_log`) cannot leave this writer with a
/// stale count.
pub(crate) struct LogFile {
    cap: u64,
    file: Mutex<File>,
}

impl LogFile {
    /// Open the log for appending, rotating away a file that an earlier
    /// session already filled to the cap.
    pub(crate) fn open(root: &Path) -> io::Result<Self> {
        Self::with_cap(root, MAX_BYTES)
    }

    /// A small cap lets the tests reach rotation without writing 10 MiB.
    pub(super) fn with_cap(root: &Path, cap: u64) -> io::Result<Self> {
        std::fs::create_dir_all(root)?;
        let file = OpenOptions::new()
            .create(true)
            .append(true)
            .open(log_path(root))?;
        if file.metadata()?.len() >= cap {
            file.set_len(0)?;
        }
        Ok(Self {
            cap,
            file: Mutex::new(file),
        })
    }

    fn append(&self, bytes: &[u8]) -> io::Result<()> {
        // A thread that panicked while holding the handle must not silence the
        // rest of the log: the file itself is still valid.
        let mut file = self.file.lock().unwrap_or_else(PoisonError::into_inner);
        // Rotate in place rather than delete-and-reopen: the file keeps its
        // identity, so a concurrent clear or read never sees a path that is
        // briefly missing, and every open handle keeps pointing at the log the
        // viewer shows.
        if file.metadata()?.len() + bytes.len() as u64 > self.cap {
            file.set_len(0)?;
        }
        file.write_all(bytes)?;
        file.flush()
    }
}

impl Write for LogFile {
    fn write(&mut self, bytes: &[u8]) -> io::Result<usize> {
        self.append(bytes)?;
        Ok(bytes.len())
    }

    fn flush(&mut self) -> io::Result<()> {
        self.file
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
            .flush()
    }
}
