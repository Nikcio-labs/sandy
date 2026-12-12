import { useEffect, useRef } from "react";
import { listen } from "../../../common/platform";
import { SETUP_DONE_EVENT, revealMainWindow } from "../handoff";
import { needsSetup } from "../setupSteps";
import { useSetupStatus, type SetupStatusState } from "./useSetupStatus";

export interface SetupOptions {
  /** Called when the first check fails, so Settings can own the error. */
  onNeedsSettings: () => void;
}

/**
 * The main window's setup lifecycle: run the startup check, reveal the
 * window only when setup is complete (the dedicated setup window owns the
 * screen otherwise), and refresh when the setup window reports a wizard pass.
 */
export function useSetup({ onNeedsSettings }: SetupOptions): SetupStatusState {
  const setup = useSetupStatus();
  const { loading, status, statusError, checkSetup } = setup;
  const bootHandled = useRef(false);

  // Route to Settings when the first setup check fails: the dashboard cannot
  // report a broken CLI and Settings has the "check again" path.
  useEffect(() => {
    if (loading || bootHandled.current) return;
    bootHandled.current = true;
    // While confirmed first-run work is pending the dedicated setup window
    // owns the screen (it reveals this window when the wizard finishes), so
    // the main window only reveals itself when nothing confirmed is left. An
    // unavailable check must not keep it hidden: that would look like a
    // sign-out and bury the Settings error banner.
    if (status && needsSetup(status)) return;
    void revealMainWindow();
    if (statusError && !status) onNeedsSettings();
  }, [loading, status, statusError, onNeedsSettings]);

  // The setup window hides itself after every wizard pass; its "done" event
  // is the one moment this window's status can be stale (the wizard just
  // changed CLI state), so refresh then instead of polling focus.
  useEffect(() => {
    const registered = listen(SETUP_DONE_EVENT, () => {
      void checkSetup();
    });
    return () => {
      void registered.then((stop) => stop());
    };
  }, [checkSetup]);

  return setup;
}
