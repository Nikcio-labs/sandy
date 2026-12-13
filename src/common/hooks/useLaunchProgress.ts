import { useEffect, useRef, useState } from "react";
import type { LaunchOutcome, LaunchProgress } from "../../domain/templates";
import {
  LAUNCH_STALL_TIMEOUT_MS,
  LAUNCH_TOTAL_TIMEOUT_MS,
  withActionTimeout,
} from "../lib/actionTimeout";
import { useMountedRef } from "./useMountedRef";

const STALLED_MESSAGE =
  "The launch stopped reporting progress. Check the sandbox list, then try again.";
const TOTAL_STALLED_MESSAGE =
  "The launch has been running for over an hour. Check the sandbox list, then try again.";

/** The live console keeps only a bounded window of recent output. */
const MAX_OUTPUT_LINES = 1_000;
const MAX_OUTPUT_CHARS = 64 * 1024;
const MAX_LINE_CHARS = 8 * 1024;
const LINE_TRUNCATED = " … [line truncated] … ";
const OUTPUT_TRUNCATED = "… [earlier console output truncated]";
/** Coalesce a burst of channel messages into one render per interval. */
const OUTPUT_FLUSH_MS = 30;

// ANSI colour codes are not interpreted by a <pre>, and bidi controls could
// reorder trusted dialog text. Both are removed before anything reaches state.
// eslint-disable-next-line no-control-regex -- matching terminal escapes is the point.
const ANSI_ESCAPE = /\u001B\[[0-?]*[ -/]*[@-~]/g;
// eslint-disable-next-line no-control-regex -- matching control/bidi characters is the point.
const CONTROL_OR_BIDI = /[\u0000-\u0008\u000B-\u001F\u007F-\u009F\u061C\u200E\u200F\u202A-\u202E\u2028\u2029\u2066-\u2069]/g;

interface ConsoleOutput {
  lines: readonly string[];
  chars: number;
  truncated: boolean;
}

const EMPTY_CONSOLE_OUTPUT: ConsoleOutput = { lines: [], chars: 0, truncated: false };

/** Remove terminal control and bidi characters from one CLI line. */
function sanitizeConsoleLine(line: string): string {
  return line.replace(ANSI_ESCAPE, "").replace(CONTROL_OR_BIDI, "");
}

function boundLine(line: string): string {
  if (line.length <= MAX_LINE_CHARS) return line;
  const half = Math.floor((MAX_LINE_CHARS - LINE_TRUNCATED.length) / 2);
  return `${line.slice(0, half)}${LINE_TRUNCATED}${line.slice(-half)}`;
}

/**
 * Append one line while retaining only the newest bounded window. Dropping an
 * old line adds a marker once so the user knows earlier output is gone.
 */
function appendConsoleLine(output: ConsoleOutput, text: string): ConsoleOutput {
  const line = boundLine(sanitizeConsoleLine(text));
  const lines = [...output.lines, line];
  let chars = output.chars + line.length + 1;
  let truncated = output.truncated;
  let first = truncated ? 1 : 0;
  while (
    (lines.length - first > MAX_OUTPUT_LINES || chars > MAX_OUTPUT_CHARS) &&
    lines.length - first > 1
  ) {
    chars -= lines[first].length + 1;
    lines.splice(first, 1);
    if (!truncated) {
      lines.unshift(OUTPUT_TRUNCATED);
      chars += OUTPUT_TRUNCATED.length + 1;
      truncated = true;
      first = 1;
    }
  }
  return { lines, chars, truncated };
}

function appendConsoleLines(output: ConsoleOutput, texts: readonly string[]): ConsoleOutput {
  let next = output;
  for (const text of texts) next = appendConsoleLine(next, text);
  return next;
}

/**
 * Shared progress state for a launch. The CLI keeps running when an idle or
 * total deadline expires or a retry starts, so callbacks from an older attempt
 * are dropped instead of overwriting the current retry's status and output.
 */
export function useLaunchProgress() {
  const mounted = useMountedRef();
  const attempt = useRef(0);
  const pending = useRef<string[]>([]);
  const flushTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [phase, setPhase] = useState<LaunchProgress | null>(null);
  const [output, setOutput] = useState<ConsoleOutput>(EMPTY_CONSOLE_OUTPUT);

  const flush = () => {
    if (flushTimer.current !== null) {
      clearTimeout(flushTimer.current);
      flushTimer.current = null;
    }
    const queued = pending.current;
    pending.current = [];
    if (mounted.current && queued.length) {
      setOutput((previous) => appendConsoleLines(previous, queued));
    }
  };

  useEffect(
    () => () => {
      if (flushTimer.current !== null) clearTimeout(flushTimer.current);
    },
    [],
  );

  const run = async (
    launch: (onProgress: (progress: LaunchProgress) => void) => Promise<LaunchOutcome>,
  ): Promise<LaunchOutcome> => {
    const current = ++attempt.current;
    // A retry may start before the previous burst's flush; keep its lines.
    flush();
    setPhase({ kind: "preparing" });
    // Retries keep the failed attempt's diagnostics above the new output.
    setOutput((previous) =>
      previous.lines.length ? appendConsoleLine(previous, "") : previous,
    );

    try {
      const result = await withActionTimeout(
        LAUNCH_STALL_TIMEOUT_MS,
        STALLED_MESSAGE,
        (reportActivity) =>
          launch((progress) => {
            if (!mounted.current || attempt.current !== current) return;
            reportActivity();
            if (progress.kind === "output") {
              pending.current.push(progress.text);
              if (flushTimer.current === null) {
                flushTimer.current = setTimeout(flush, OUTPUT_FLUSH_MS);
              }
            } else {
              setPhase(progress);
            }
          }),
        { timeoutMs: LAUNCH_TOTAL_TIMEOUT_MS, message: TOTAL_STALLED_MESSAGE },
      );
      if (!mounted.current || attempt.current !== current) return result;
      // Keep the last lines of a burst that finished before its flush timer.
      flush();
      setPhase({ kind: "ready" });
      // A late channel message after completion must not reopen the progress UI.
      attempt.current += 1;
      return result;
    } catch (failure) {
      // The command cannot be cancelled; invalidate its callbacks before the
      // caller shows the retry.
      if (attempt.current === current) {
        attempt.current += 1;
        flush();
        if (mounted.current) setPhase(null);
      }
      throw failure;
    }
  };

  return { phase, lines: output.lines, run };
}
