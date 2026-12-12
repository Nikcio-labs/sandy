import { useCallback, useEffect, useState } from "react";
import type { SetupStatus } from "../../../domain/sandbox";
import { checkSetup } from "../../../domain/sandbox";

export interface SetupStatusState {
  status: SetupStatus | null;
  statusError: string | null;
  /** True until the first setup check resolves. */
  loading: boolean;
  /**
   * Run the setup check (a full `sbx` diagnostics batch). Only call this
   * where the answer can change: after a setup action, or on an explicit
   * user request. The sandbox list polls `sbx ls` on its own.
   */
  checkSetup: () => Promise<SetupStatus | null>;
}

/**
 * The setup-status state machine: one setup check at startup decides whether
 * the main window can reveal (incomplete setup hands the screen to the
 * dedicated setup window), and later checks run only when setup-relevant
 * actions run — the setup wizard's steps and the Settings "check again"
 * buttons. Nothing polls: setup state only changes through setup actions,
 * and the sandbox list has its own `sbx ls` refresh.
 */
export function useSetupStatus(): SetupStatusState {
  const [status, setStatus] = useState<SetupStatus | null>(null);
  const [statusError, setStatusError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const checkSetupNow = useCallback(async () => {
    try {
      const next = await checkSetup();
      // A temporarily unavailable check must not erase a previously verified result.
      setStatus((previous) =>
        previous && next.sbxInstalled
          ? {
              ...next,
              signedIn: next.signedIn ?? previous.signedIn,
              imagePasteOn: next.imagePasteOn ?? previous.imagePasteOn,
              sshSetUp: next.sshSetUp ?? previous.sshSetUp,
            }
          : next,
      );
      setStatusError(null);
      return next;
    } catch (error) {
      setStatusError(String(error));
      return null;
    }
  }, []);

  useEffect(() => {
    let active = true;
    void checkSetupNow().then(() => {
      if (!active) return;
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, [checkSetupNow]);

  return {
    status,
    statusError,
    loading,
    checkSetup: checkSetupNow,
  };
}
