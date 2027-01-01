import { useEffect, useMemo, useRef } from "react";
import { Spinner } from "./Progress";
import type { LaunchProgress } from "../../domain/templates";
import "./LaunchConsole.css";

const phaseLabels: Record<Exclude<LaunchProgress["kind"], "output">, string> = {
  preparing: "Preparing the sandbox environment…",
  authorizing: "Checking trusted kit sources…",
  creating: "Creating the sandbox image and container…",
  starting: "Starting the sandbox…",
  ready: "Sandbox is ready.",
};

/** The user-facing status line for a launch phase; console output has none. */
export const launchPhaseLabel = (progress: LaunchProgress | null) =>
  progress === null || progress.kind === "output" ? null : phaseLabels[progress.kind];

/** Live console for every template launch route. Callers keep it mounted after a failure or a retry so the CLI's diagnostics stay readable; the phase line only appears while a step is running. */
export function LaunchConsole({
  phase = null,
  lines,
  label = "Launch console output",
  emptyText = "Waiting for sbx output…",
}: {
  phase?: LaunchProgress | null;
  lines: readonly string[];
  label?: string;
  emptyText?: string;
}) {
  const end = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    // For long builds the user watches the tail; keep it in view without scrolling the surrounding page.
    end.current?.scrollIntoView({ block: "nearest" });
  }, [lines]);

  const status = launchPhaseLabel(phase);
  const text = useMemo(() => (lines.length ? lines.join("\n") : emptyText), [lines, emptyText]);

  return (
    <div className="launch-console">
      {status && (
        <p className="statusline" role="status">
          {phase?.kind !== "ready" && <Spinner />} {status}
        </p>
      )}
      <pre className="console" role="log" aria-label={label} tabIndex={0}>
        {text}
        {lines.length > 0 && <span ref={end} aria-hidden="true" />}
      </pre>
    </div>
  );
}
