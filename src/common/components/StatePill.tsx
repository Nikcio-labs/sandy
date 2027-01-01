import { cva } from "class-variance-authority";
import { cn } from "../lib/cn";
import { stateKind } from "../lib/sandboxState";

const stateVariants = cva(
  "state inline-flex max-w-full items-center gap-2 rounded-pill px-[9px] py-[3px] text-meta font-mid [overflow-wrap:anywhere]",
  {
    variants: {
      kind: {
        running: "running bg-green-soft text-green",
        stopped: "stopped bg-surface-sunken text-muted",
        inactive: "inactive bg-sand-soft text-sand",
      },
    },
    defaultVariants: {
      kind: "stopped",
    },
  },
);

export function StatePill({ state, className }: { state: string; className?: string }) {
  const label = state.replace(/^[•○]\s*/, "").trim() || "Unknown";
  const kind = stateKind(state);
  return (
    <span data-slot="state-pill" data-state={kind} className={cn(stateVariants({ kind }), className)}>
      <span className="dot size-1.5 shrink-0 rounded-full bg-current" aria-hidden="true" />
      {label.charAt(0).toUpperCase() + label.slice(1)}
    </span>
  );
}
