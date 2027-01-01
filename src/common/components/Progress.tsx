import type { ComponentProps } from "react";

export function Spinner({ className, ...props }: ComponentProps<"span">) {
  return <span aria-hidden="true" {...props} className={["spinner", className].filter(Boolean).join(" ")} />;
}

export function SkeletonRow() {
  return (
    <div className="skeleton" aria-hidden="true">
      <div className="bone face" />
      <div>
        <div className="bone line" />
        <div className="bone line short" />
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
      {...props}
      className={["progress-track", className].filter(Boolean).join(" ")}
      max={max}
    />
  );
}
