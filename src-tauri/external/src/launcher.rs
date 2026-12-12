//! Native process launching and the OS credential vault used by launcher
//! processes.
//!
//! The commands, their arguments, and the meaning of a stored secret belong to
//! the caller. This module only provides the platform mechanics: a shell-free
//! process launcher and a keyring entry per caller-supplied id.

use std::process::{Command, Stdio};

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
/// return. On Windows it waits for the child and returns its exit code.
/// Arguments, environment pairs, and the optional working directory are passed
/// through verbatim; stdin, stdout, and stderr stay attached to the caller.
pub fn run(
    command: &str,
    args: &[String],
    dir: Option<&str>,
    env: &[(String, String)],
) -> Result<i32, String> {
    if command.is_empty() {
        return Err("no command was provided".to_string());
    }

    let mut process = Command::new(command);
    process
        .args(args)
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
