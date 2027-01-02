import type { ComponentProps } from "react";
import { cn } from "../lib/cn";

export function ActionBar({
  align = "start",
  className,
  ...props
}: ComponentProps<"div"> & { align?: "start" | "end" }) {
  return (
    <div
      data-slot="action-bar"
      {...props}
      className={cn(
        "actionbar mt-6 flex flex-wrap items-center gap-5",
        align === "end" ? "end justify-end" : "justify-start",
        className,
      )}
    />
  );
}

export function ActionGroup({ className, ...props }: ComponentProps<"div">) {
  return (
    <div
      data-slot="action-group"
      {...props}
      className={cn("actions flex flex-wrap items-center gap-2", className)}
    />
  );
}

export function SectionHeader({ className, ...props }: ComponentProps<"div">) {
  return (
    <div
      data-slot="section-header"
      {...props}
      className={cn(
        "sectionhead flex flex-wrap items-center justify-between gap-[14px] [&>div]:min-w-[min(100%,200px)] [&>div]:flex-1 [&_h2]:mb-1.5 [&_h3]:mb-1.5 [&_p:last-child]:mb-0",
        className,
      )}
    />
  );
}

export function StatusLine({ className, role = "status", ...props }: ComponentProps<"p">) {
  return (
    <p
      data-slot="status-line"
      role={role}
      {...props}
      className={cn(
        "statusline flex items-center gap-2.5 text-body-sm leading-loose text-muted",
        className,
      )}
    />
  );
}

export function HelpText({
  intro = false,
  className,
  ...props
}: ComponentProps<"p"> & { intro?: boolean }) {
  return (
    <p
      data-slot="help-text"
      {...props}
      className={cn(
        "help block text-body-sm font-normal text-muted [overflow-wrap:anywhere]",
        intro ? "intro mb-[18px] mt-0 leading-loose" : "mt-2 leading-relaxed",
        className,
      )}
    />
  );
}

export function FieldGrid({ className, ...props }: ComponentProps<"div">) {
  return (
    <div
      data-slot="field-grid"
      {...props}
      className={cn("fields grid min-w-0 grid-cols-2 gap-3 max-narrow:grid-cols-1", className)}
    />
  );
}

export function Fieldset({
  framed = true,
  className,
  ...props
}: ComponentProps<"fieldset"> & { framed?: boolean }) {
  return (
    <fieldset
      data-slot="fieldset"
      {...props}
      className={cn(
        framed
          ? "fieldset my-[22px] min-w-0 rounded-lg border border-line bg-surface px-[18px] pb-2.5 pt-[14px] shadow-panel"
          : "catalog-unframed m-0 min-w-0 border-0 p-0",
        className,
      )}
    />
  );
}
