import { useCallback, useEffect, useRef, useState } from "react";
import type { SandboxInfo } from "../../../domain/sandbox";
import { listSandboxes } from "../../../domain/sandbox";
import { actionErrorMessage } from "../../../common/lib/actionTimeout";
import { SandboxActions } from "../sandboxActions";
import type { ActionSource, PendingAction, SandboxAction } from "../sandboxActions";

const successLabels: Record<SandboxAction, string> = {
  start: "Started",
  stop: "Stopped",
  restart: "Restarted",
  terminal: "Opened a terminal for",
  vscode: "Requested VS Code for",
};

/** The sandbox list data engine: periodic refresh with in-flight dedup, and running per-sandbox actions with toasts. The page component only renders. */
export function useSandboxDashboard({
  installed,
  onCount,
}: {
  installed: boolean;
  onCount: (count: number) => void;
}) {
  const [sandboxes, setSandboxes] = useState<SandboxInfo[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [pending, setPending] = useState(() => new Map<string, PendingAction>());
  const [notice, setNotice] = useState<{ kind: "success" | "error"; text: string } | null>(null);
  const busySandboxes = useRef(new Set<string>());
  const inFlight = useRef<{
    generation: number;
    promise: Promise<void>;
  } | null>(null);
  const generation = useRef(0);
  // A failed read shows a banner; polling it again would start a fresh read that keeps that banner's retry disabled. Retry and window focus still read.
  const failing = useRef(false);
  // Successful removals stay hidden until a list read that started after them confirms the CLI no longer reports the sandbox. A read that started earlier may still contain the deleted row.
  const removed = useRef(new Map<string, number>());
  const removalEpoch = useRef(0);
  const sandboxesRef = useRef<SandboxInfo[] | null>(null);

  const publishList = useCallback(
    (list: SandboxInfo[]) => {
      sandboxesRef.current = list;
      setSandboxes(list);
      onCount(list.length);
    },
    [onCount],
  );

  const refresh = useCallback(
    async (afterAction = false): Promise<void> => {
      const requestGeneration = generation.current;
      const existing = inFlight.current;
      if (existing?.generation === requestGeneration) {
        await existing.promise;
        // A poll started before an action finished can contain stale state.
        if (!afterAction || requestGeneration !== generation.current) return;
        // Another completed action may already have queued the fresh request.
        if (inFlight.current?.generation === requestGeneration) {
          return inFlight.current.promise;
        }
      }
      if (requestGeneration !== generation.current) return;
      const request = { generation: requestGeneration, promise: Promise.resolve() };
      inFlight.current = request;
      const startRemovalEpoch = removalEpoch.current;
      setRefreshing(true);
      request.promise = (async () => {
        try {
          const list = await listSandboxes();
          if (requestGeneration !== generation.current) return;
          for (const [name, epoch] of removed.current) {
            if (epoch <= startRemovalEpoch) removed.current.delete(name);
          }
          const visible = list.filter((item) => !removed.current.has(item.name));
          failing.current = false;
          publishList(visible);
          setError(null);
        } catch (failure) {
          if (requestGeneration === generation.current) {
            failing.current = true;
            setError(actionErrorMessage(failure));
          }
        } finally {
          if (inFlight.current === request) {
            inFlight.current = null;
            if (requestGeneration === generation.current) setRefreshing(false);
          }
        }
      })();
      await request.promise;
    },
    [publishList],
  );

  useEffect(() => {
    // A generation also protects against stale responses during StrictMode remounts.
    generation.current += 1;
    if (installed) void refresh();
    return () => {
      generation.current += 1;
    };
  }, [refresh, installed]);

  useEffect(() => {
    if (!installed) return;
    const timer = setInterval(() => {
      // While the last read failed the banner owns the next attempt, so the poll must not start a read that disables its retry.
      if (!failing.current) void refresh();
    }, 5000);
    const onFocus = () => void refresh(true);
    window.addEventListener("focus", onFocus);
    return () => {
      clearInterval(timer);
      window.removeEventListener("focus", onFocus);
    };
  }, [refresh, installed]);

  const recordRemoved = useCallback(
    (name: string) => {
      removalEpoch.current += 1;
      removed.current.set(name, removalEpoch.current);
      busySandboxes.current.delete(name);
      setPending((current) => {
        if (!current.has(name)) return current;
        const next = new Map(current);
        next.delete(name);
        return next;
      });
      const current = sandboxesRef.current;
      if (current) {
        const next = current.filter((item) => item.name !== name);
        if (next.length !== current.length) publishList(next);
      }
      setNotice({ kind: "success", text: `Removed ${name}.` });
      void refresh(true);
    },
    [publishList, refresh],
  );

  const runAction = async (name: string, action: SandboxAction, source?: ActionSource) => {
    if (removed.current.has(name)) {
      throw new Error(`Sandbox ${name} was removed.`);
    }
    if (busySandboxes.current.has(name)) {
      throw new Error(`An action is already in progress for ${name}.`);
    }
    const actionGeneration = generation.current;
    busySandboxes.current.add(name);
    setPending((current) => new Map(current).set(name, { action, source }));
    setNotice(null);
    try {
      await SandboxActions[action](name);
      if (actionGeneration === generation.current) {
        setNotice({ kind: "success", text: `${successLabels[action]} ${name}.` });
      }
    } catch (failure) {
      if (actionGeneration === generation.current) {
        setNotice({
          kind: "error",
          text: `Couldn’t ${action === "terminal" ? "open a terminal for" : action === "vscode" ? "open VS Code for" : action} ${name}: ${actionErrorMessage(failure)}`,
        });
      }
      throw failure;
    } finally {
      // The toast (or the action's own error) already reports the outcome; the follow-up read must land whenever the CLI answers, without holding the row's controls. Some list readers are slow or wedged.
      busySandboxes.current.delete(name);
      if (actionGeneration === generation.current) {
        setPending((current) => {
          const next = new Map(current);
          next.delete(name);
          return next;
        });
        void refresh(true);
      }
    }
  };

  return {
    sandboxes,
    error,
    refreshing,
    pending,
    notice,
    dismissNotice: () => setNotice(null),
    notify: setNotice,
    refresh,
    recordRemoved,
    runAction,
    isActionInFlight: (name: string) =>
      busySandboxes.current.has(name) || removed.current.has(name),
  };
}
