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

export function SkeletonRow({ className }: { className?: string }) {
  return (
    <div
      data-slot="skeleton-row"
      className={cn(
        "skeleton flex items-center gap-3 border-b border-line px-4 py-[22px] last:border-b-0",
        className,
      )}
      aria-hidden="true"
    >
      <div className="bone face size-[35px] rounded-[5px] bg-surface-sunken" />
      <div>
        <div className="bone line my-1.5 h-[10px] w-[150px] rounded-[5px] bg-surface-sunken" />
        <div className="bone line short my-1.5 h-[10px] w-24 rounded-[5px] bg-surface-sunken" />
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
        "progress-track my-[14px] block h-[5px] w-full overflow-hidden rounded-card border-0 bg-surface-sunken",
        className,
      )}
      max={max}
    />
  );
}
