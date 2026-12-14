import { useEffect, useRef, useState } from "react";
import type { LaunchProgress } from "../../domain/templates";
import {
  LAUNCH_STALL_TIMEOUT_MS,
  LAUNCH_TOTAL_TIMEOUT_MS,
  withActionTimeout,
} from "../lib/actionTimeout";
import { useMountedRef } from "./useMountedRef";

const STALLED_MESSAGE =
  "The launch stopped reporting progress. Check the sandbox list, then try again.";

const TOTAL_TIMEOUT_MESSAGE =
  "The launch exceeded the 60-minute limit. Check the sandbox list, then try again.";

export const MAX_CONSOLE_LINES = 1_000;
export const MAX_CONSOLE_LINE_CHARS = 4_096;
const CONSOLE_FLUSH_MS = 30;

// Match ANSI CSI sequences (`ESC [ ...`) and OSC sequences (`ESC ] ... BEL/ST`).
// eslint-disable-next-line no-control-regex
const ANSI_ESCAPE = /\u001b(?:\[[0-?]*[ -/]*[@-~]|\][^\u0007\u001b]*(?:\u0007|\u001b\\))/g;
// Non-tab C0/C1 control characters and Unicode bidi override/isolate controls.
// eslint-disable-next-line no-control-regex
const UNSAFE_CONTROLS = /[\u0000-\u0008\u000b-\u001f\u007f-\u009f\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]/g;

/**
 * Normalize one CLI stdout line for display in `<pre>`:
 * - Strip ANSI CSI and OSC escape sequences.
 * - For carriage-return progress updates (`a\rb\rc`), keep the final non-empty
 *   frame instead of mashing frames into one unreadable line.
 * - Strip control and bidi spoofing characters, then bound character length.
 */
export function sanitizeConsoleLine(raw: string): string {
  const withoutAnsi = raw.replace(ANSI_ESCAPE, "");
  let resolved = withoutAnsi;
  if (withoutAnsi.includes("\r")) {
    const frames = withoutAnsi.split("\r");
    resolved = "";
    for (let i = frames.length - 1; i >= 0; i -= 1) {
      if (frames[i] !== "") {
        resolved = frames[i];
        break;
      }
    }
  }
  const clean = resolved.replace(UNSAFE_CONTROLS, "");
  if (clean.length <= MAX_CONSOLE_LINE_CHARS) {
    return clean;
  }
  const half = Math.floor(MAX_CONSOLE_LINE_CHARS / 2);
  return `${clean.slice(0, half)}…${clean.slice(clean.length - half)}`;
}

/**
 * Single-pass O(K + M) ring-buffer append: sanitizes `incoming`, concatenates
 * onto `existing`, and retains at most `limit` newest lines.
 */
export function appendConsoleLines(
  existing: readonly string[],
  incoming: readonly string[],
  limit = MAX_CONSOLE_LINES,
): string[] {
  if (incoming.length === 0) return existing as string[];
  const sanitized = incoming.map(sanitizeConsoleLine);
  if (sanitized.length >= limit) {
    return sanitized.slice(sanitized.length - limit);
  }
  const keepExisting = Math.min(existing.length, limit - sanitized.length);
  return existing.slice(existing.length - keepExisting).concat(sanitized);
}

/**
 * Shared progress state for a launch. Coalesces streamed lines into a bounded
 * ring buffer so verbose builds stay responsive without dropping the live
 * tail. The CLI keeps running when a deadline expires or a retry starts, so
 * callbacks from an older attempt are dropped instead of overwriting the
 * current retry's status and output.
 */
export function useLaunchProgress() {
  const mounted = useMountedRef();
  const attempt = useRef(0);
  const [phase, setPhase] = useState<LaunchProgress | null>(null);
  const [lines, setLines] = useState<string[]>([]);
  const pendingRef = useRef<string[]>([]);
  const flushTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const flushPending = () => {
    if (flushTimerRef.current !== null) {
      clearTimeout(flushTimerRef.current);
      flushTimerRef.current = null;
    }
    if (pendingRef.current.length === 0) return;
    const batch = pendingRef.current;
    pendingRef.current = [];
    if (mounted.current) {
      setLines((previous) => appendConsoleLines(previous, batch));
    }
  };

  useEffect(() => {
    return () => {
      if (flushTimerRef.current !== null) {
        clearTimeout(flushTimerRef.current);
        flushTimerRef.current = null;
      }
      pendingRef.current = [];
    };
  }, []);

  const run = async (
    launch: (onProgress: (progress: LaunchProgress) => void) => Promise<string>,
  ): Promise<string> => {
    const current = ++attempt.current;
    flushPending();
    setPhase({ kind: "preparing" });
    // Retries keep the failed attempt's diagnostics above the new output.
    setLines((previous) => (previous.length > 0 ? appendConsoleLines(previous, [""]) : previous));

    try {
      const result = await withActionTimeout(
        LAUNCH_STALL_TIMEOUT_MS,
        STALLED_MESSAGE,
        (reportActivity) =>
          launch((progress) => {
            if (!mounted.current || attempt.current !== current) return;
            reportActivity();
            if (progress.kind === "output") {
              pendingRef.current.push(progress.text);
              if (pendingRef.current.length > MAX_CONSOLE_LINES * 2) {
                pendingRef.current = pendingRef.current.slice(-MAX_CONSOLE_LINES);
              }
              if (flushTimerRef.current === null) {
                flushTimerRef.current = setTimeout(flushPending, CONSOLE_FLUSH_MS);
              }
            } else {
              flushPending();
              setPhase(progress);
            }
          }),
        { timeoutMs: LAUNCH_TOTAL_TIMEOUT_MS, message: TOTAL_TIMEOUT_MESSAGE },
      );
      if (!mounted.current || attempt.current !== current) return result;
      flushPending();
      setPhase({ kind: "ready" });
      // A late channel message after completion must not reopen the progress UI.
      attempt.current += 1;
      return result;
    } catch (failure) {
      // The command cannot be cancelled; invalidate its callbacks before the
      // caller shows the retry.
      if (attempt.current === current) {
        flushPending();
        attempt.current += 1;
        if (mounted.current) setPhase(null);
      }
      throw failure;
    }
  };

  return { phase, lines, run };
}
