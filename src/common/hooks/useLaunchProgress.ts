import { useRef, useState } from "react";
import type { LaunchProgress } from "../../domain/templates";
import { LAUNCH_STALL_TIMEOUT_MS, withActionTimeout } from "../lib/actionTimeout";
import { useMountedRef } from "./useMountedRef";

const STALLED_MESSAGE =
  "The launch stopped reporting progress. Check the sandbox list, then try again.";

/**
 * Shared progress state for a launch. The CLI keeps running when the idle
 * deadline expires or a retry starts, so callbacks from an older attempt are
 * dropped instead of overwriting the current retry's status and output.
 */
export function useLaunchProgress() {
  const mounted = useMountedRef();
  const attempt = useRef(0);
  const [phase, setPhase] = useState<LaunchProgress | null>(null);
  const [output, setOutput] = useState("");

  const run = async (
    launch: (onProgress: (progress: LaunchProgress) => void) => Promise<string>,
  ): Promise<string> => {
    const current = ++attempt.current;
    setPhase({ kind: "preparing" });
    // Retries keep the failed attempt's diagnostics above the new output.
    setOutput((previous) => (previous ? `${previous}\n` : ""));

    try {
      const result = await withActionTimeout(
        LAUNCH_STALL_TIMEOUT_MS,
        STALLED_MESSAGE,
        (reportActivity) =>
          launch((progress) => {
            if (!mounted.current || attempt.current !== current) return;
            reportActivity();
            if (progress.kind === "output") {
              setOutput((previous) => (previous ? `${previous}\n${progress.text}` : progress.text));
            } else {
              setPhase(progress);
            }
          }),
      );
      if (!mounted.current || attempt.current !== current) return result;
      setPhase({ kind: "ready" });
      // A late channel message after completion must not reopen the progress UI.
      attempt.current += 1;
      return result;
    } catch (failure) {
      // The command cannot be cancelled; invalidate its callbacks before the
      // caller shows the retry.
      if (attempt.current === current) {
        attempt.current += 1;
        if (mounted.current) setPhase(null);
      }
      throw failure;
    }
  };

  return { phase, output, run };
}
