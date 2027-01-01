import { useEffect, useMemo, useRef } from "react";
import { cn } from "../lib/cn";
import { Spinner } from "./Progress";
import type { LaunchProgress } from "../../domain/templates";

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

/** Live console for every template launch route. */
export function LaunchConsole({
  phase = null,
  lines,
  label = "Launch console output",
  emptyText = "Waiting for sbx output…",
  className,
}: {
  phase?: LaunchProgress | null;
  lines: readonly string[];
  label?: string;
  emptyText?: string;
  className?: string;
}) {
  const end = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    end.current?.scrollIntoView({ block: "nearest" });
  }, [lines]);

  const status = launchPhaseLabel(phase);
  const text = useMemo(() => (lines.length ? lines.join("\n") : emptyText), [lines, emptyText]);

  return (
    <div data-slot="launch-console" className={cn("launch-console mt-4", className)}>
      {status && (
        <p
          className="statusline flex items-center gap-2.5 text-body-sm leading-loose text-muted"
          role="status"
        >
          {phase?.kind !== "ready" && <Spinner />} {status}
        </p>
      )}
      <pre
        className="console mb-0 mt-2.5 max-h-[180px] overflow-y-auto whitespace-pre-wrap rounded-lg bg-ink p-[15px] font-mono text-body-sm leading-[1.8] text-surface-soft [overflow-wrap:anywhere] [tab-size:2]"
        role="log"
        aria-label={label}
        tabIndex={0}
      >
        {text}
        {lines.length > 0 && <span ref={end} aria-hidden="true" />}
      </pre>
    </div>
  );
}
