//! Minimal executable lookup for the paths Sandy needs to launch.

use std::path::{Path, PathBuf};

/// Find an executable by name on `PATH`, or verify an explicit path.
pub(crate) fn which(program: impl AsRef<Path>) -> Option<PathBuf> {
    let program = program.as_ref();
    if program.is_absolute() || program.components().count() > 1 {
        let candidate = if program.is_absolute() {
            program.to_path_buf()
        } else {
            std::env::current_dir().ok()?.join(program)
        };
        return candidates(&candidate)
            .into_iter()
            .find(|candidate| is_executable(candidate));
    }

    let path = std::env::var_os("PATH")?;
    for directory in std::env::split_paths(&path) {
        let directory = if directory.is_absolute() {
            directory
        } else {
            std::env::current_dir().ok()?.join(directory)
        };
        let candidate = directory.join(program);
        if let Some(found) = candidates(&candidate)
            .into_iter()
            .find(|candidate| is_executable(candidate))
        {
            return Some(found);
        }
    }
    None
}

#[cfg(windows)]
fn candidates(path: &Path) -> Vec<PathBuf> {
    let extensions: Vec<String> = std::env::var_os("PATHEXT")
        .map(|value| {
            value
                .to_string_lossy()
                .split(';')
                .filter(|extension| extension.starts_with('.'))
                .map(str::to_string)
                .collect()
        })
        .filter(|extensions: &Vec<String>| !extensions.is_empty())
        .unwrap_or_else(|| {
            [".COM", ".EXE", ".BAT", ".CMD"]
                .into_iter()
                .map(str::to_string)
                .collect()
        });
    let has_executable_extension = path
        .extension()
        .and_then(|extension| extension.to_str())
        .is_some_and(|extension| {
            extensions
                .iter()
                .any(|known| known[1..].eq_ignore_ascii_case(extension))
        });
    if has_executable_extension {
        return vec![path.to_path_buf()];
    }
    let mut candidates = vec![path.to_path_buf()];
    for extension in extensions {
        let mut candidate = path.as_os_str().to_os_string();
        candidate.push(extension);
        candidates.push(PathBuf::from(candidate));
    }
    candidates
}

#[cfg(not(windows))]
fn candidates(path: &Path) -> Vec<PathBuf> {
    vec![path.to_path_buf()]
}

#[cfg(unix)]
fn is_executable(path: &Path) -> bool {
    use std::os::unix::fs::PermissionsExt;

    std::fs::metadata(path)
        .is_ok_and(|metadata| metadata.is_file() && metadata.permissions().mode() & 0o111 != 0)
}

#[cfg(not(unix))]
fn is_executable(path: &Path) -> bool {
    std::fs::metadata(path).is_ok_and(|metadata| metadata.is_file())
}

#[cfg(test)]
mod tests {
    use super::which;

    #[test]
    fn explicit_paths_must_exist() {
        assert!(which("/definitely/not/here/program").is_none());
        assert!(which(".").is_none());
    }
}
