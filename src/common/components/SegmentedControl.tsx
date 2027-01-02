import type { ReactNode } from "react";
import { cn } from "../lib/cn";

export function SegmentedControl<T extends string>({
  label,
  variant = "standard",
  value,
  options,
  onChange,
  className,
}: {
  label: string;
  variant?: "standard" | "filter";
  value: T;
  options: readonly { value: T; label: ReactNode; disabled?: boolean }[];
  onChange: (value: T) => void;
  className?: string;
}) {
  const isFilter = variant === "filter";
  return (
    <div
      data-slot="segmented-control"
      data-variant={variant}
      className={cn(
        isFilter
          ? "state-filters flex flex-wrap gap-x-0.5 gap-y-1"
          : "segmented flex gap-1 rounded-lg bg-surface-sunken p-1",
        className,
      )}
      role="group"
      aria-label={label}
    >
      {options.map((option) => {
        const pressed = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            disabled={option.disabled}
            aria-pressed={pressed}
            onClick={() => onChange(option.value)}
            className={cn(
              isFilter
                ? "flex items-center gap-1.5 rounded-md border-0 bg-transparent px-2.5 py-2 text-body-sm font-mid text-muted [&_span]:text-meta [&_span]:tabular-nums hover:not-disabled:bg-surface-soft aria-pressed:bg-brand-soft aria-pressed:text-brand-dark"
                : "min-w-0 flex-auto whitespace-nowrap rounded-md border-0 bg-transparent p-2 text-body-sm font-semibold text-muted transition-[background-color,color] duration-hover ease-hover hover:not-disabled:text-ink aria-pressed:bg-surface aria-pressed:text-brand-dark aria-pressed:shadow-panel",
            )}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}
