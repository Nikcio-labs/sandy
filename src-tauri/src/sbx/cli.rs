//! Discovery of the `sbx` executable and the shared command runner.
//!
//! The generic mechanics live in `sandy_external::sbx`; this module applies
//! Sandy's logging and redaction policy to each invocation and turns CLI
//! output into the `Result<String, String>` shape the rest of the app uses.

use std::path::PathBuf;
use std::time::Duration;

pub use sandy_external::sbx::cli::SBX_COMMAND;

#[cfg(test)]
pub(crate) use sandy_external::sbx::cli::first_executable;

use sandy_external::sbx::cli::{Captured, Error as CliError, READ_DEADLINE};

pub(crate) fn sbx_executable() -> Result<PathBuf, String> {
    sandy_external::sbx::cli::sbx_executable().map_err(|error| error.to_string())
}

pub fn is_sbx_installed() -> bool {
    sandy_external::sbx::cli::is_sbx_installed()
}

/// Install the SSH client configuration for the managed `<name>.sbx` hosts.
pub fn setup_ssh() -> Result<String, String> {
    let command = sandy_external::sbx::commands::setup_ssh();
    run_capture(&command.arg_refs())
}

/// Run `sbx` with args, capturing stdout (stderr is merged into the error
/// path only, so progress noise never pollutes parsed output).
pub fn run_capture(args: &[&str]) -> Result<String, String> {
    let result = run_capture_inner(args);
    crate::logging::cli_call(args, &result);
    result
}

fn run_capture_inner(args: &[&str]) -> Result<String, String> {
    sandy_external::sbx::cli::capture(args)
        .map_err(|error| cli_error(args, error))
        .and_then(|captured| finish_capture(args, captured))
}

/// Interpret a finished child's output: stdout on success, stderr (or stdout)
/// with the exit code on failure. Both the command line and the CLI's stderr
/// in the failure message are redacted: these strings are logged again by
/// `command_call` when a command wraps them, and the log must not carry
/// user-typed setting values. A stdout-only failure body goes through the
/// command's output policy in [`crate::logging::failure_body`], so withheld
/// secret reports and value-bearing settings payloads never become an error.
fn finish_capture(args: &[&str], captured: Captured) -> Result<String, String> {
    let text = captured.stdout;
    if !captured.status.success() {
        let body = crate::logging::failure_body(args, &captured.stderr, &text);
        return Err(format!(
            "{} {} failed (exit {}):\n{}",
            SBX_COMMAND,
            crate::logging::redact_args(args).join(" "),
            captured.status.code().unwrap_or(-1),
            crate::logging::redact_text(args, &body)
        ));
    }
    Ok(text.trim().to_string())
}

/// Run `sbx` under the read deadline. Reads are queries against local state,
/// and the few bounded non-reads only dispatch work (the daemon start the setup
/// check performs), so stopping either is safe: nothing is half-applied and the
/// caller's next step probes the real state. Writes use [`run_capture`]: they
/// can legitimately wait for a user or download images, and killing one can
/// leave the CLI's work half done.
pub fn run_bounded(args: &[&str]) -> Result<String, String> {
    run_bounded_within(args, READ_DEADLINE)
}

/// [`run_bounded`] with an explicit deadline. Tests use it to prove that a
/// wedged command is stopped without waiting out the real one.
pub(crate) fn run_bounded_within(args: &[&str], deadline: Duration) -> Result<String, String> {
    let result = sandy_external::sbx::cli::capture_within(args, deadline)
        .map_err(|error| cli_error(args, error))
        .and_then(|captured| finish_capture(args, captured));
    crate::logging::cli_call(args, &result);
    result
}

/// Run `sbx` with args and `stdin` piped to the process, capturing stdout.
/// Values that must not become CLI arguments (secret values) travel this way.
pub(crate) fn run_capture_stdin(args: &[&str], stdin: &str) -> Result<String, String> {
    // Both command errors and successful output can echo a rejected credential.
    let input = stdin.trim_end_matches('\n');
    let result = sandy_external::sbx::cli::capture_stdin(args, stdin)
        .map_err(|error| cli_error(args, error))
        .and_then(|mut captured| {
            if !input.is_empty() {
                captured.stderr = captured.stderr.replace(input, crate::logging::REDACTED);
                captured.stdout = captured.stdout.replace(input, crate::logging::REDACTED);
            }
            finish_capture(args, captured)
        });
    crate::logging::cli_call(args, &result);
    result
}

/// Run `sbx` with args, streaming each output line as it is printed to a
/// callback, and returning the full stdout like [`run_capture`] does.
pub fn run_capture_lines(args: &[&str], line: &mut dyn FnMut(&str)) -> Result<String, String> {
    let outcome = sandy_external::sbx::cli::capture_lines(args, line)
        .map_err(|error| cli_error(args, error))
        .and_then(|captured| finish_capture(args, captured));
    crate::logging::cli_call(args, &outcome);
    outcome
}

/// Turn a process-level runner error into the message Sandy shows. Reading
/// and waiting failures during streaming include the CLI's stderr tail, which
/// has already been drained by the runner.
fn cli_error(args: &[&str], error: CliError) -> String {
    let context = || {
        format!(
            "{} {} failed",
            SBX_COMMAND,
            crate::logging::redact_args(args).join(" ")
        )
    };
    match error {
        CliError::NotFound(message) => message,
        CliError::Spawn(_) | CliError::MissingPipe | CliError::Stdin(_) | CliError::Wait(_) => {
            error.to_string()
        }
        CliError::StreamRead { source, stderr } => format!(
            "{}:\nfailed to read {} output: {}\n{}",
            context(),
            SBX_COMMAND,
            source,
            crate::logging::redact_text(args, stderr.trim())
        ),
        CliError::StreamWait { source, stderr } => format!(
            "{}:\nfailed to wait for {}: {}\n{}",
            context(),
            SBX_COMMAND,
            source,
            crate::logging::redact_text(args, stderr.trim())
        ),
        CliError::Timeout { after } => format!(
            "{}: no answer within {after:?}, so {SBX_COMMAND} was stopped",
            context()
        ),
        CliError::PipeStalled => format!(
            "{}:\n{SBX_COMMAND} exited but left its output pipe open",
            context()
        ),
    }
}
