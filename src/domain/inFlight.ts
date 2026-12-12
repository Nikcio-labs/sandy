/**
 * Deduplicates a read and bounds how long its cached promise may live.
 *
 * The backend stops a wedged `sbx` read and rejects the invoke, so a normal
 * failure arrives here as an ordinary rejection. This deadline is the second
 * line of defence for the case the backend cannot cover — a promise that never
 * settles at all — because `shareInFlight` caches it at module scope: one lost
 * invoke would otherwise make every later poll, focus event and retry await the
 * same dead promise for the rest of the session.
 */

/**
 * Derived from the backend's read deadline of 45 seconds
 * (`src-tauri/external/src/sbx/cli.rs`): the margin is the IPC round trip, so a
 * read the backend stops reaches the UI with the CLI's own message and this
 * guard only fires when the invoke itself is lost.
 */
export const READ_TIMEOUT_MS = 50_000;

export class ReadTimeoutError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ReadTimeoutError";
  }
}

/**
 * Races a read against a deadline. The abandoned invoke may still settle
 * later; its result is ignored, which is safe because reads do not mutate
 * state.
 */
export function withReadTimeout<T>(
  operation: () => Promise<T>,
  timeoutMs = READ_TIMEOUT_MS,
): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const expired = new Promise<never>((_, reject) => {
    timer = setTimeout(
      () => reject(new ReadTimeoutError("The local Docker Sandboxes CLI did not answer in time.")),
      timeoutMs,
    );
  });
  return Promise.race([operation(), expired]).finally(() => clearTimeout(timer));
}

/**
 * Deduplicates concurrent calls to one read: while a call is in flight, every
 * other caller awaits the same promise instead of spawning a duplicate. React
 * StrictMode's double-invoked effects and overlapping window-focus handlers
 * each fire two identical backend commands; this makes them one CLI run.
 *
 * A rejected read drops the cache, so the next poll, focus event or retry
 * starts a new read instead of awaiting a promise that may never settle.
 */
export function shareInFlight<T>(
  operation: () => Promise<T>,
  timeoutMs = READ_TIMEOUT_MS,
): () => Promise<T> {
  let inFlight: Promise<T> | null = null;
  return () => {
    if (!inFlight) {
      inFlight = withReadTimeout(operation, timeoutMs).finally(() => {
        inFlight = null;
      });
    }
    return inFlight;
  };
}
