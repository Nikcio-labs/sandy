import { cva } from "class-variance-authority";
import type { ReactNode } from "react";
import { cn } from "../lib/cn";
import { stateKind, stateLabel } from "../lib/sandboxState";

export type StatusTone = "neutral" | "green" | "sand" | "red";

const statusPillVariants = cva("inline-flex max-w-full shrink-0 items-center [overflow-wrap:anywhere]", {
  variants: {
    shape: {
      pill: "gap-2 rounded-pill px-2.5 py-0.5 text-meta font-mid",
      tag: "gap-1.5 whitespace-nowrap rounded-sm px-2 py-0.5 text-micro font-semibold leading-normal",
    },
    tone: {
      neutral: "bg-surface-sunken text-muted",
      green: "bg-green-soft text-green",
      sand: "bg-sand-soft text-sand",
      red: "bg-red-soft text-red",
    },
  },
  defaultVariants: {
    shape: "pill",
    tone: "neutral",
  },
});

export function StatusPill({
  tone = "neutral",
  shape = "pill",
  className,
  children,
  "data-slot": dataSlot = "status-pill",
  "data-state": dataState,
}: {
  tone?: StatusTone;
  shape?: "pill" | "tag";
  className?: string;
  children: ReactNode;
  "data-slot"?: string;
  "data-state"?: string;
}) {
  return (
    <span
      data-slot={dataSlot}
      data-state={dataState}
      data-tone={tone}
      className={cn(statusPillVariants({ shape, tone }), className)}
    >
      <span className="dot size-1.5 shrink-0 rounded-full bg-current" aria-hidden="true" />
      {children}
    </span>
  );
}

const stateTone: Record<ReturnType<typeof stateKind>, StatusTone> = {
  running: "green",
  stopped: "neutral",
  inactive: "sand",
};

export function StatePill({ state, className }: { state: string; className?: string }) {
  const label = stateLabel(state) || "Unknown";
  const kind = stateKind(state);
  return (
    <StatusPill
      data-slot="state-pill"
      data-state={kind}
      tone={stateTone[kind]}
      className={cn("state", kind, className)}
    >
      {label.charAt(0).toUpperCase() + label.slice(1)}
    </StatusPill>
  );
}
