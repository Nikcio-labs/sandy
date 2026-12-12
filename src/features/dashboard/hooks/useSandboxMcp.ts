import { useCallback, useEffect, useRef, useState } from "react";
import type { SandboxMcp } from "../../../domain/mcp";
import { inspectSandboxMcp } from "../../../domain/mcp";
import {
  ACTION_TIMEOUT_MS,
  actionErrorMessage,
  withActionTimeout,
} from "../../../common/lib/actionTimeout";

const POLL_INTERVAL_MS = 10_000;
// Focus can fire repeatedly while the user moves between windows; a read
// younger than this is fresh enough to reuse.
const MIN_READ_GAP_MS = 5_000;

type InFlight = { sandbox: string; promise: Promise<void> };

/**
 * Reads one sandbox's MCP gateway state. The inspector is the only caller, so
 * the hook keeps the last successful snapshot while a refresh is running or
 * failing, and never lets a response from another sandbox or mount apply.
 */
export function useSandboxMcp({
  sandbox,
  installed,
  running,
}: {
  sandbox: string;
  installed: boolean;
  running: boolean;
}) {
  // The stored value keeps the sandbox it belongs to. Even if a caller does
  // not remount this hook when the selection changes, the render for the new
  // sandbox cannot show the previous sandbox's gateway state.
  const [stored, setStored] = useState<{ sandbox: string; value: SandboxMcp } | null>(null);
  const [loading, setLoading] = useState(installed);
  const [error, setError] = useState<string | null>(null);
  const generation = useRef(0);
  const sequence = useRef(0);
  const inFlight = useRef<InFlight | null>(null);
  const lastAttempt = useRef(0);

  const refresh = useCallback(
    async (force = false): Promise<void> => {
      if (!installed) return;
      const name = sandbox;
      const existing = inFlight.current;
      if (existing?.sandbox === name) {
        await existing.promise;
        if (!force) return;
      }
      if (!force && Date.now() - lastAttempt.current < MIN_READ_GAP_MS) return;

      const requestGeneration = generation.current;
      const request = ++sequence.current;
      lastAttempt.current = Date.now();
      setLoading(true);
      setError(null);

      const promise = (async () => {
        try {
          const next = await withActionTimeout(
            ACTION_TIMEOUT_MS,
            "Reading the sandbox’s MCP gateway did not finish. Try again.",
            () => inspectSandboxMcp(name),
          );
          if (requestGeneration !== generation.current || request !== sequence.current) return;
          setStored({ sandbox: name, value: next });
        } catch (failure) {
          if (requestGeneration !== generation.current || request !== sequence.current) return;
          setError(actionErrorMessage(failure));
        } finally {
          if (request === sequence.current) setLoading(false);
        }
      })();

      inFlight.current = { sandbox: name, promise };
      await promise;
      if (inFlight.current?.promise === promise) inFlight.current = null;
    },
    [installed, sandbox],
  );

  useEffect(() => {
    generation.current += 1;
    sequence.current += 1;
    inFlight.current = null;
    lastAttempt.current = 0;
    setStored(null);
    setError(null);
    setLoading(false);
    if (installed) void refresh(true);
  }, [installed, refresh]);

  const previousRunning = useRef(running);
  useEffect(() => {
    if (previousRunning.current === running) return;
    previousRunning.current = running;
    // A gateway starts and stops with the sandbox, so its attachment state may
    // differ from the snapshot read before the lifecycle change.
    void refresh(true);
  }, [running, refresh]);

  useEffect(() => {
    if (!installed) return;
    const onFocus = () => void refresh();
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [installed, refresh]);

  useEffect(() => {
    if (!installed || !running) return;
    const timer = setInterval(() => void refresh(), POLL_INTERVAL_MS);
    return () => clearInterval(timer);
  }, [installed, refresh, running]);

  const snapshot = stored?.sandbox === sandbox ? stored.value : null;

  return { snapshot, loading, error, refresh };
}
