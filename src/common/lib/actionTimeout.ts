/**
 * A dialog that blocks closing while an IPC action runs is safe only while the
 * action is actually progressing. A wedged `sbx` call never settles, so the
 * busy state would otherwise disable every button and suppress Escape forever.
 *
 * These deadlines are UI-side only: Tauri invokes cannot be cancelled, so the
 * command keeps running after the dialog re-enables. A late result is ignored.
 */

/** Short CLI actions: remove, delete, secret writes, opening a terminal. */
export const ACTION_TIMEOUT_MS = 30_000;

/**
 * A launch can be silent for many minutes while the CLI downloads images or
 * tools; ten minutes is normal on a slow connection. Give the idle deadline a
 * wider margin so only a genuinely stuck command trips it.
 */
export const LAUNCH_STALL_TIMEOUT_MS = 15 * 60_000;

/**
 * Hard wall-clock cap for a streaming launch so a continuous-output loop
 * cannot extend the idle timer indefinitely.
 */
export const LAUNCH_TOTAL_TIMEOUT_MS = 60 * 60_000;

export class ActionTimeoutError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ActionTimeoutError";
  }
}

/** Tauri rejects with the CLI's own message string; local guards reject with an Error. */
export const actionErrorMessage = (failure: unknown) =>
  failure instanceof Error ? failure.message : String(failure);

export interface TotalTimeoutOptions {
  timeoutMs: number;
  message: string;
}

/**
 * Races an action against a deadline. `reportActivity` restarts the countdown,
 * which is what lets a streaming launch use an idle timeout while one-shot
 * commands use a total one. Optional `total` caps overall wall-clock time even
 * while activity keeps arriving. Rejecting with a clear message is enough to
 * show the retry and re-enable the dialog; the action itself is left running.
 */
export function withActionTimeout<T>(
  timeoutMs: number,
  message: string,
  action: (reportActivity: () => void) => Promise<T>,
  total?: TotalTimeoutOptions,
): Promise<T> {
  let idleTimer: ReturnType<typeof setTimeout> | undefined;
  let totalTimer: ReturnType<typeof setTimeout> | undefined;
  let expire: (error: Error) => void = () => {};
  const expired = new Promise<never>((_, reject) => {
    expire = reject;
  });
  const reportActivity = () => {
    clearTimeout(idleTimer);
    idleTimer = setTimeout(() => expire(new ActionTimeoutError(message)), timeoutMs);
  };
  if (total) {
    totalTimer = setTimeout(() => expire(new ActionTimeoutError(total.message)), total.timeoutMs);
  }
  reportActivity();
  return Promise.race([action(reportActivity), expired]).finally(() => {
    clearTimeout(idleTimer);
    clearTimeout(totalTimer);
  });
}
