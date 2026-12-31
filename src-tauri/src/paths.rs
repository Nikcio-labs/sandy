//! Canonical path helpers for paths handed to external tools.

use std::fs;
use std::io;
use std::path::{Path, PathBuf};

#[cfg(windows)]
use std::ffi::OsStr;
#[cfg(windows)]
use std::os::windows::ffi::OsStrExt;
#[cfg(windows)]
use std::path::{Component, Prefix};

/// Like `std::fs::canonicalize`, but converts Windows verbatim disk paths (`\\?\C:\...`) back to ordinary paths when that is safe. The `sbx` CLI and file dialogs use the ordinary form, while long paths, reserved DOS device names, and UNC paths keep the verbatim form because simplifying them would change their meaning.
pub(crate) fn canonicalize(path: impl AsRef<Path>) -> io::Result<PathBuf> {
    let canonical = fs::canonicalize(path)?;
    #[cfg(windows)]
    if is_safe_to_simplify(&canonical) {
        if let Some(simplified) = canonical.to_str().and_then(|path| path.get(4..)) {
            return Ok(PathBuf::from(simplified));
        }
    }
    Ok(canonical)
}

#[cfg(windows)]
fn is_safe_to_simplify(path: &Path) -> bool {
    let mut components = path.components();
    match components.next() {
        Some(Component::Prefix(prefix)) if matches!(prefix.kind(), Prefix::VerbatimDisk(..)) => {}
        _ => return false,
    }
    for component in components {
        match component {
            Component::RootDir => {}
            Component::Normal(name) => {
                if !is_valid_filename(name) || is_reserved_name(name) {
                    return false;
                }
            }
            _ => return false,
        }
    }
    path.as_os_str().encode_wide().count() <= 260
}

#[cfg(windows)]
fn is_valid_filename(name: &OsStr) -> bool {
    let Some(text) = name.to_str() else {
        return false;
    };
    if text.is_empty() || text.encode_utf16().count() > 255 {
        return false;
    }
    if text.as_bytes().iter().any(|&byte| {
        matches!(
            byte,
            0..=31 | b'<' | b'>' | b':' | b'"' | b'/' | b'\\' | b'|' | b'?' | b'*'
        )
    }) {
        return false;
    }
    !matches!(text.as_bytes().last(), Some(b' ' | b'.'))
}

#[cfg(windows)]
const RESERVED_NAMES: [&str; 22] = [
    "AUX", "NUL", "PRN", "CON", "COM1", "COM2", "COM3", "COM4", "COM5", "COM6", "COM7", "COM8",
    "COM9", "LPT1", "LPT2", "LPT3", "LPT4", "LPT5", "LPT6", "LPT7", "LPT8", "LPT9",
];

#[cfg(windows)]
fn is_reserved_name(name: &OsStr) -> bool {
    let Some(stem) = Path::new(name).file_stem().and_then(OsStr::to_str) else {
        return false;
    };
    let trimmed = stem.trim_end_matches([' ', '.']);
    trimmed.len() <= 4
        && RESERVED_NAMES
            .iter()
            .any(|reserved| trimmed.eq_ignore_ascii_case(reserved))
}

#[cfg(test)]
#[allow(clippy::expect_used)]
mod tests {
    use super::canonicalize;

    #[test]
    fn canonicalize_returns_an_absolute_path() {
        let path = canonicalize(".").expect("current directory canonicalizes");
        assert!(path.is_absolute());
        assert!(path.is_dir());
    }
}
