/**
 * Safety-net deadline for deduplicated reads: strictly above the backend's
 * 25 s composite deadline (and 20 s per-command read deadline) so the
 * backend's own error reaches the UI first, while guaranteeing a wedged IPC
 * invoke can never trap the splash screen or poison future retries.
 */
export const READ_TIMEOUT_MS = 35_000;

export const CLI_READ_TIMEOUT_MESSAGE =
  "The local Docker Sandboxes CLI did not answer in time. Check that Docker Sandboxes is running and try again.";

export class ReadTimeoutError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ReadTimeoutError";
  }

  override toString(): string {
    return this.message;
  }
}

export interface ShareInFlightOptions {
  timeoutMs?: number;
  timeoutMessage?: string;
}

/**
 * Deduplicates concurrent calls to one async operation: while a call is in
 * flight, every other caller awaits the same promise instead of spawning a
 * duplicate. React StrictMode's double-invoked effects and overlapping
 * window-focus handlers each fire two identical backend commands; this makes
 * them one run.
 *
 * When `timeoutMs` is set, a call that never settles is rejected after the
 * deadline and evicted from the cache so subsequent retries start fresh.
 */
export function shareInFlight<T>(
  operation: () => Promise<T>,
  options: ShareInFlightOptions = {},
): () => Promise<T> {
  const { timeoutMs = READ_TIMEOUT_MS, timeoutMessage = CLI_READ_TIMEOUT_MESSAGE } = options;
  let inFlight: Promise<T> | null = null;
  return () => {
    if (!inFlight) {
      let timer: ReturnType<typeof setTimeout> | undefined;
      const run = new Promise<T>((resolve, reject) => {
        if (timeoutMs > 0) {
          timer = setTimeout(() => {
            if (inFlight === run) inFlight = null;
            reject(new ReadTimeoutError(timeoutMessage));
          }, timeoutMs);
        }
        operation().then(
          (value) => {
            clearTimeout(timer);
            resolve(value);
          },
          (error: unknown) => {
            clearTimeout(timer);
            reject(error);
          },
        );
      }).finally(() => {
        clearTimeout(timer);
        if (inFlight === run) inFlight = null;
      });
      inFlight = run;
    }
    return inFlight;
  };
}
