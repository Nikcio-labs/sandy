export interface InvariantFinding {
  message: string;
  html?: string;
  selector?: string;
}

export interface InvariantOutcome {
  /** Number of target elements or surfaces checked (0 means none matched on screen). */
  checked: number;
  violations: InvariantFinding[];
}

export interface Invariant {
  id: string;
  title: string;
  rule: string;
  /** Story slugs under `components-` that own this rule; empty means global across all stories. */
  components: string[];
  /** Optional CSS selector for target elements used for snippet preview and canvas highlighting. */
  selector?: string;
  /** Self-contained browser check; must not close over Node or module state because Playwright serializes it. */
  check: () => InvariantOutcome;
}

export function always(definition: Invariant): Invariant {
  return definition;
}
