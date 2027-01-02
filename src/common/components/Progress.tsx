import type { ComponentProps } from "react";
import { cn } from "../lib/cn";

export function Spinner({ className, ...props }: ComponentProps<"span">) {
  return (
    <span
      data-slot="spinner"
      aria-hidden="true"
      {...props}
      className={cn(
        "spinner inline-block size-3 shrink-0 animate-spin rounded-full border-[1.5px] border-current border-r-transparent",
        className,
      )}
    />
  );
}

export function Skeleton({ className, ...props }: ComponentProps<"span">) {
  return (
    <span
      data-slot="skeleton"
      aria-hidden="true"
      {...props}
      className={cn("bone block rounded-sm bg-surface-sunken", className)}
    />
  );
}

export function SkeletonRow({ className }: { className?: string }) {
  return (
    <div
      data-slot="skeleton-row"
      className={cn(
        "skeleton flex items-center gap-3 border-b border-line px-4 py-5 last:border-b-0",
        className,
      )}
      aria-hidden="true"
    >
      <Skeleton className="face size-9 shrink-0" />
      <div className="min-w-0 flex-1">
        <Skeleton className="line my-1.5 h-2.5 w-[150px] max-w-full" />
        <Skeleton className="line short my-1.5 h-2.5 w-24 max-w-full" />
      </div>
    </div>
  );
}

// Native progress paints the fill without inline styles, which the desktop CSP blocks.
export function Progress({
  className,
  max = 100,
  ...props
}: ComponentProps<"progress"> & { "aria-label": string }) {
  return (
    <progress
      data-slot="progress"
      {...props}
      className={cn(
        "progress-track my-3.5 block h-[5px] w-full overflow-hidden rounded-pill border-0 bg-surface-sunken",
        className,
      )}
      max={max}
    />
  );
}
