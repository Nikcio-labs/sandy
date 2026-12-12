import { useCallback, useEffect, useRef, useState } from "react";
import { getCurrentWindow } from "../../../common/platform";
import type { SetupStatus } from "../../../domain/sandbox";
import { checkSetup, closeSplash, quitApp, revealMain } from "../../../domain/sandbox";
import Icon from "../../../common/components/Icon";
import logo from "../../../assets/logo.png";
import { announceSetupDone } from "../handoff";
import { needsSetup } from "../setupSteps";
import SetupWizard from "./SetupWizard";
import "./SetupWindow.css";

/**
 * The dedicated first-run setup window: after the splash, the check decides
 * between handing off to the main window and showing the wizard. It starts
 * hidden and shows itself only when setup work is found; reopened later
 * (sandboxes banner), the focus listener re-runs the check.
 */
export default function SetupWindow() {
  /** The check has not answered yet: show nothing (the splash still covers). */
  const [decided, setDecided] = useState(false);
  const [status, setStatus] = useState<SetupStatus | null>(null);
  /** Set once the main window is revealed; the setup window then hides. */
  const [handedOff, setHandedOff] = useState(false);
  /** Whether the wizard was shown, i.e. CLI state may have changed. */
  const wizardShown = useRef(false);

  const handOff = useCallback((announce: boolean) => {
    setHandedOff(true);
    const reveal = revealMain().catch(() => {});
    // A wizard pass may have changed CLI state; the main window's copy of
    // the status is stale until it re-checks, which the event tells it to
    // do. A plain boot handoff changed nothing — skip the extra check.
    if (announce) void reveal.then(() => announceSetupDone().catch(() => {}));
    void reveal.then(() => getCurrentWindow().hide());
  }, []);

  const decide = useCallback(
    (next: SetupStatus | null, announce: boolean) => {
      setStatus(next);
      setDecided(true);
      if (next && !needsSetup(next)) {
        // A boot check with no confirmed work (complete, or an unavailable
        // verdict) hands off silently. A later check (the window was
        // reopened) announces so the main window refreshes a status it may
        // have copied at boot. Once the wizard is on screen, its Finish setup
        // or Set up later action owns the handoff: taking over here would
        // skip the summary.
        if (!wizardShown.current) handOff(announce);
        return;
      }
      wizardShown.current = true;
      // First run: drop the splash (always-on-top, it would cover the
      // wizard) and step forward. Reopened later: already visible.
      void closeSplash()
        .catch(() => {})
        .then(() => getCurrentWindow().show());
    },
    [handOff],
  );

  /**
   * Re-run the check and keep the wizard's status in sync with the verdict:
   * a retry can confirm the step, confirm it is still outstanding, or find
   * the check still unavailable.
   */
  const recheck = useCallback(async () => {
    const next = await checkSetup();
    if (next) setStatus(next);
    return next;
  }, []);

  useEffect(() => {
    let active = true;
    void checkSetup()
      .then((next) => {
        if (active) decide(next, false);
      })
      .catch(() => {
        // The check failed (e.g. a CLI crash): let the main window's error
        // handling take over instead of trapping the user in setup.
        if (active) handOff(false);
      });
    return () => {
      active = false;
    };
  }, [decide, handOff]);

  // The window stays mounted after first-run setup; when the sandboxes
  // banner reopens it, refresh the verdict instead of replaying stale state.
  useEffect(() => {
    const window = getCurrentWindow();
    const registered = window.onFocusChanged(({ payload: focused }) => {
      if (!focused || document.visibilityState !== "visible") return;
      setHandedOff(false);
      // Time has passed since the last verdict (the user may have run setup
      // commands themselves); always re-check on focus.
      void checkSetup().then((next) => decide(next, true)).catch(() => handOff(true));
    });
    void registered.catch(() => {});
    return () => {
      void registered.then((stop) => stop()).catch(() => {});
    };
  }, [decide, handOff]);

  if (!decided || handedOff || !status) return null;

  return (
    <div className="setupwindow">
      <header className="setupwindow-bar" data-tauri-drag-region>
        <img src={logo} alt="" />
        <span>Sandy</span>
        {/* Closing the window alone would reveal the main window (the
        destroyed-window fallback); quitting is the user's intent here. */}
        <button
          type="button"
          className="iconbtn setupwindow-close"
          aria-label="Quit Sandy"
          onClick={() => void quitApp().catch(() => {})}
        >
          <Icon name="close" size={16} />
        </button>
      </header>
      <div className="setupwindow-body">
        <SetupWizard
          status={status}
          onCheckSetup={recheck}
          onDone={() => handOff(wizardShown.current)}
        />
      </div>
    </div>
  );
}
