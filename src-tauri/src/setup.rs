//! Setup status: whether the `sbx` CLI is installed, and how far the local
//! configuration (authentication, clipboard setting, SSH) has come.

use std::sync::{Arc, Condvar, Mutex, OnceLock};
use std::time::{Duration, Instant};

use serde::Serialize;

use crate::sbx::{self, CheckExplanation};

/// Every call spawns CLI processes (daemon probe, `sbx diagnose`, a settings
/// read), so call it only where the answer can change: once at startup, after
/// a setup action (wizard step, login, SSH setup), or on an explicit user
/// request ("check again"). Never poll it — sandbox data comes from `sbx ls`.
#[derive(Serialize, Clone)]
pub struct SetupStatus {
    pub sbx_installed: bool,
    // Unavailable checks are not evidence that the user signed out or disabled setup.
    pub signed_in: Option<bool>,
    pub image_paste_on: Option<bool>,
    pub ssh_set_up: Option<bool>,
    /// The CLI and its daemon are from different sbx builds. sbx refuses
    /// daemon-backed commands until `sbx daemon restart`, and its retry
    /// prompt cannot be answered from Sandy.
    pub daemon_restart_required: bool,
    /// The CLI's own explanation of the Authentication verdict (message,
    /// detail, hint) — available even when the check is unavailable.
    pub auth_explanation: Option<CheckExplanation>,
    /// The CLI's own explanation of the SSH config verdict.
    pub ssh_explanation: Option<CheckExplanation>,
    /// A non-blocking note about a check whose verdict may be a false alarm
    /// (e.g. the SSH config check's known Windows false alarm).
    pub warnings: Vec<String>,
    pub issues: Vec<String>,
}

struct InFlightCheck {
    result: Mutex<Option<Result<SetupStatus, String>>>,
    done: Condvar,
}

/// Run the full setup check: whether the `sbx` CLI is installed, and how far
/// the local configuration (authentication, clipboard setting, SSH) has come.
/// The main window and the setup window run in separate webviews inside this
/// process and both probe at startup; deduplicating concurrent calls here lets
/// both share one bounded CLI pass instead of serializing twice on `START_LOCK`.
pub(crate) fn check_setup() -> Result<SetupStatus, String> {
    static ACTIVE: OnceLock<Mutex<Option<Arc<InFlightCheck>>>> = OnceLock::new();
    let slot = ACTIVE.get_or_init(|| Mutex::new(None));
    let mut active = slot.lock().unwrap_or_else(|e| e.into_inner());
    if let Some(in_flight) = active.as_ref().map(Arc::clone) {
        drop(active);
        let mut guard = in_flight.result.lock().unwrap_or_else(|e| e.into_inner());
        while guard.is_none() {
            guard = in_flight
                .done
                .wait(guard)
                .unwrap_or_else(|e| e.into_inner());
        }
        return guard
            .clone()
            .unwrap_or_else(|| Err("Setup check did not complete".into()));
    }
    let in_flight = Arc::new(InFlightCheck {
        result: Mutex::new(None),
        done: Condvar::new(),
    });
    *active = Some(Arc::clone(&in_flight));
    drop(active);

    let outcome = run_check_within(sandy_external::sbx::cli::COMPOSITE_READ_DEADLINE);

    {
        let mut guard = in_flight.result.lock().unwrap_or_else(|e| e.into_inner());
        *guard = Some(outcome.clone());
        in_flight.done.notify_all();
    }
    *slot.lock().unwrap_or_else(|e| e.into_inner()) = None;
    outcome
}

fn run_check_within(budget: Duration) -> Result<SetupStatus, String> {
    let deadline = Instant::now() + budget;
    let sbx_installed = sbx::is_sbx_installed();
    if !sbx_installed {
        return Ok(SetupStatus {
            sbx_installed,
            signed_in: Some(false),
            image_paste_on: Some(false),
            ssh_set_up: Some(false),
            daemon_restart_required: false,
            auth_explanation: None,
            ssh_explanation: None,
            warnings: Vec::new(),
            issues: Vec::new(),
        });
    }
    let mut issues = Vec::new();
    fn checked(result: Result<bool, String>, issues: &mut Vec<String>) -> Option<bool> {
        match result {
            Ok(value) => Some(value),
            Err(error) => {
                issues.push(error);
                None
            }
        }
    }
    // One diagnose run answers both sign-in and SSH; a shared failure is
    // reported once.
    let checks = sbx::diagnose_setup_checks_until(deadline);
    let mut shared_issue: Option<String> = None;
    let signed_in = match checks.signed_in {
        Ok(value) => Some(value),
        Err(error) => {
            shared_issue = Some(error);
            None
        }
    };
    let ssh_set_up = match checks.ssh_set_up {
        Ok(value) => Some(value),
        Err(error) => {
            // The two checks fail together whenever the diagnose run itself
            // failed (identical errors). Differing errors mean two distinct
            // problems, so keep both.
            if shared_issue.as_deref() != Some(error.as_str()) {
                if let Some(previous) = shared_issue.take() {
                    issues.push(previous);
                }
                shared_issue = Some(error);
            }
            None
        }
    };
    if let Some(error) = shared_issue {
        issues.push(error);
    }
    let warnings: Vec<String> = checks.ssh_warning.into_iter().collect();
    let daemon_restart_required = checks.daemon_restart_required;
    let auth_explanation = checks.auth_explanation;
    let ssh_explanation = checks.ssh_explanation;
    // Skip the daemon-backed clipboard probe when the daemon needs a restart
    // or could not be reached: retrying ensure_daemon would only repeat the
    // same error. When diagnose timed out and consumed the composite budget,
    // `deadline` is already exhausted so `get_setting_until` also skips spawning.
    let image_paste_on = if daemon_restart_required
        || checks.daemon_unavailable
        || deadline.saturating_duration_since(Instant::now()).is_zero()
    {
        None
    } else {
        checked(
            sbx::get_setting_until("clipboard.imagePaste", deadline).and_then(|value| {
                if value.eq_ignore_ascii_case("true") {
                    Ok(true)
                } else if value.eq_ignore_ascii_case("false") {
                    Ok(false)
                } else {
                    Err("Could not determine whether clipboard image pasting is enabled".into())
                }
            }),
            &mut issues,
        )
    };
    Ok(SetupStatus {
        sbx_installed,
        signed_in,
        image_paste_on,
        ssh_set_up,
        daemon_restart_required,
        auth_explanation,
        ssh_explanation,
        warnings,
        issues,
    })
}
