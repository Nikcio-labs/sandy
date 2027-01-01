import type { ReactNode } from "react";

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
  return (
    <div
      className={[variant === "filter" ? "state-filters" : "segmented", className]
        .filter(Boolean)
        .join(" ")}
      role="group"
      aria-label={label}
    >
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          disabled={option.disabled}
          aria-pressed={option.value === value}
          onClick={() => onChange(option.value)}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}
