//! Native process launching and the OS credential vault used by launcher
//! processes.
//!
//! The commands, their arguments, and the meaning of a stored secret belong to
//! the caller. This module only provides the platform mechanics: a shell-free
//! process launcher and a keyring entry per caller-supplied id.

use std::process::{Command, Stdio};

#[cfg(windows)]
use std::path::{Path, PathBuf};

/// Keychain service / Windows credential target for launch secrets. The
/// caller's id is the keyring user, so each launcher gets its own entry.
const CREDENTIAL_SERVICE: &str = "com.nikcio.sandy.launcher";

const VAULT_UNAVAILABLE: &str = "secure credential storage is unavailable";

fn entry(id: &str) -> Result<keyring::Entry, String> {
    if id.is_empty() {
        return Err("a launch secret id is required".to_string());
    }
    keyring::Entry::new(CREDENTIAL_SERVICE, id).map_err(|_| VAULT_UNAVAILABLE.to_string())
}

/// Store a launch secret, replacing any value previously stored for `id`.
///
/// Errors intentionally omit the keyring's platform message so a failed
/// operation cannot echo stored data or host details to the caller.
pub fn store(id: &str, payload: &str) -> Result<(), String> {
    entry(id)?
        .set_password(payload)
        .map_err(|_| "could not save the launch secret in secure credential storage".to_string())
}

/// Read a launch secret previously stored for `id`.
pub fn read(id: &str) -> Result<String, String> {
    entry(id)?.get_password().map_err(|error| match error {
        keyring::Error::NoEntry => "no launch secret is stored for this launcher".to_string(),
        _ => "could not read the launch secret from secure credential storage".to_string(),
    })
}

/// Remove the launch secret for `id`. A missing secret is already the desired
/// end state, so callers can repeat cleanup without a special case.
pub fn delete(id: &str) -> Result<(), String> {
    match entry(id)?.delete_credential() {
        Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
        Err(_) => {
            Err("could not remove the launch secret from secure credential storage".to_string())
        }
    }
}

/// Run a native executable without a shell.
///
/// On Unix this replaces the current process, so a successful call does not
/// return. On Windows it waits for the child and returns its exit code; the
/// launcher and child share a kill-on-close job, so the child does not survive
/// the launcher. Arguments, environment pairs, and the optional working
/// directory are passed through verbatim; stdin, stdout, and stderr stay
/// attached to the caller.
pub fn run(
    command: &str,
    args: &[String],
    dir: Option<&str>,
    env: &[(String, String)],
) -> Result<i32, String> {
    if command.is_empty() {
        return Err("no command was provided".to_string());
    }

    let mut process = launcher_process(command, args, dir);
    process
        .stdin(Stdio::inherit())
        .stdout(Stdio::inherit())
        .stderr(Stdio::inherit());
    for (key, value) in env {
        process.env(key, value);
    }
    if let Some(dir) = dir {
        process.current_dir(dir);
    }

    #[cfg(unix)]
    {
        use std::os::unix::process::CommandExt;

        let error = process.exec();
        Err(format!("could not start {command}: {error}"))
    }

    #[cfg(windows)]
    {
        use crate::sbx::cli::HideConsole;

        // The launcher runs windowless in release builds. A console-subsystem
        // tool would otherwise allocate its own console window on every start.
        process.hide_console();

        // Windows does not terminate children with their parent. Assigning the
        // launcher itself to a kill-on-close job before spawning makes the tool
        // inherit the job, so it dies with the launcher the way an exec'd child
        // does on Unix. Starting it unmanaged would let it outlive the
        // launcher, so job setup failure fails the launch.
        let job = kill_on_close_job()
            .map_err(|error| format!("could not set up the launcher job: {error}"))?;

        // Closing the last job handle terminates every process in the job,
        // including this launcher. Keep the handle open until the process exits;
        // the OS then closes it and takes the child down with the launcher.
        std::mem::forget(job);

        let status = process
            .status()
            .map_err(|error| format!("could not start {command}: {error}"))?;
        Ok(status.code().unwrap_or(-1))
    }

    #[cfg(not(any(unix, windows)))]
    {
        let _ = process;
        Err("native process launching is not supported on this platform".to_string())
    }
}

/// Build the process for a registered command. Windows package runners such
/// as `npx` are `.cmd` shims; resolve them through PATH/PATHEXT first, then let
/// Rust's process builder apply its hardened batch-file invocation.
#[cfg(not(windows))]
fn launcher_process(command: &str, args: &[String], _dir: Option<&str>) -> Command {
    let mut process = Command::new(command);
    process.args(args);
    process
}

#[cfg(windows)]
fn launcher_process(command: &str, args: &[String], dir: Option<&str>) -> Command {
    // Rust's Windows process builder recognizes an absolute .cmd/.bat path and
    // routes it through cmd.exe with hardened argument quoting. Resolve package
    // runner shims first so the child cannot pick a same-named file from the
    // sandbox's working directory instead of PATH.
    let program = windows_command_path(command, dir).map_or_else(
        || command.to_string(),
        |path| path.to_string_lossy().into_owned(),
    );
    let mut process = Command::new(program);
    process.args(args);
    process
}

#[cfg(windows)]
fn windows_command_path(command: &str, dir: Option<&str>) -> Option<PathBuf> {
    let command = command
        .strip_prefix('"')
        .and_then(|value| value.strip_suffix('"'))
        .unwrap_or(command);
    let path = Path::new(command);
    let extensions = std::env::var_os("PATHEXT")
        .unwrap_or_else(|| ".COM;.EXE;.BAT;.CMD".into())
        .to_string_lossy()
        .split(';')
        .filter(|extension| !extension.is_empty())
        .map(str::to_string)
        .collect::<Vec<_>>();
    let has_extension = path
        .extension()
        .and_then(|extension| extension.to_str())
        .is_some_and(|extension| {
            extensions.iter().any(|known| {
                known
                    .trim_start_matches('.')
                    .eq_ignore_ascii_case(extension)
            })
        });
    let working = dir.filter(|dir| !dir.is_empty()).map(Path::new);
    if path.is_absolute() || command.contains(['\\', '/']) {
        let base = if path.is_absolute() {
            path.to_path_buf()
        } else {
            working.unwrap_or(Path::new(".")).join(path)
        };
        if base.is_file() && has_extension {
            return Some(base);
        }
        return extensions
            .iter()
            .map(|extension| PathBuf::from(format!("{}{extension}", base.display())))
            .find(|candidate| candidate.is_file());
    }
    let search = std::env::var_os("PATH")?;
    for directory in std::env::split_paths(&search) {
        if has_extension {
            let candidate = directory.join(command);
            if candidate.is_file() {
                return Some(candidate);
            }
            continue;
        }
        for extension in &extensions {
            let candidate = directory.join(format!("{command}{extension}"));
            if candidate.is_file() {
                return Some(candidate);
            }
        }
    }
    None
}

/// Create a job whose last handle closing terminates every associated process,
/// then associate the current process with it. Children spawned afterwards
/// inherit the job, so they also die when the launcher exits.
#[cfg(windows)]
fn kill_on_close_job() -> std::io::Result<win32job::Job> {
    use win32job::{ExtendedLimitInfo, Job};

    let mut limits = ExtendedLimitInfo::new();
    limits.limit_kill_on_job_close();
    let job = Job::create_with_limit_info(&limits)?;
    job.assign_current_process()?;
    Ok(job)
}

#[cfg(test)]
#[allow(clippy::unwrap_used, clippy::expect_used, clippy::panic)]
mod tests {
    use super::*;

    #[test]
    fn empty_command_is_rejected_without_spawning() {
        let error = run("", &[], None, &[]).expect_err("empty command should fail");
        assert!(error.contains("no command"));
    }

    #[cfg(unix)]
    #[test]
    fn missing_executable_is_reported() {
        let error = run("/sandy-test/definitely-not-an-executable", &[], None, &[])
            .expect_err("missing executable should fail");
        assert!(error.contains("could not start"));
    }

    #[test]
    fn empty_ids_are_rejected_before_the_vault_is_opened() {
        assert!(store("", "payload").is_err());
        assert!(read("").is_err());
        assert!(delete("").is_err());
    }

    #[test]
    #[ignore = "requires an unlocked OS credential vault"]
    fn secret_round_trip_and_idempotent_delete() {
        let id = format!("sandy-launcher-test-{}", std::process::id());
        store(&id, "{\"token\":\"test\"}").expect("store secret");
        assert_eq!(read(&id).expect("read secret"), "{\"token\":\"test\"}");
        delete(&id).expect("delete secret");
        delete(&id).expect("delete missing secret");
        assert!(read(&id).is_err());
    }
}
