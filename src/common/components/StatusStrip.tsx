import type { ReactNode } from "react";
import { cn } from "../lib/cn";
import { Button } from "./Button";

/** A one-line status strip in a fixed 36px slot so appearing/clearing never reflows content below. */
export function StatusStrip({
  tone = "error",
  children,
  detail,
  actionLabel,
  onAction,
  disabled,
  className,
}: {
  tone?: "error";
  children?: ReactNode;
  detail?: string | null;
  actionLabel?: string;
  onAction?: (trigger?: HTMLButtonElement) => void;
  disabled?: boolean;
  className?: string;
}) {
  return (
    <div
      data-slot="status-slot"
      aria-live="polite"
      aria-atomic="true"
      className={cn("status-slot mb-2 h-9", className)}
    >
      {children && (
        <div
          data-slot="status-strip"
          className={cn(
            "status-strip flex h-full items-center gap-2.5 overflow-hidden rounded-md border border-red-border bg-red-soft pl-3 pr-1.5 text-meta text-red",
            tone,
          )}
          role="status"
        >
          <div className="status-copy flex min-w-0 flex-1 flex-col">
            <strong className="status-sentence truncate font-semibold leading-[1.2]">
              {children}
            </strong>
            {detail && (
              <span
                className="status-detail truncate text-micro leading-[1.2] opacity-85"
                title={detail}
              >
                {detail}
              </span>
            )}
          </div>
          {actionLabel && onAction && (
            <Button
              size="small"
              className="h-[26px] min-h-0 shrink-0 border-red-border px-2.5 py-[2px] text-meta text-red"
              aria-disabled={disabled || undefined}
              onClick={(event) => onAction(event.currentTarget)}
            >
              {actionLabel}
            </Button>
          )}
        </div>
      )}
    </div>
  );
}
