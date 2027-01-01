import type { ComponentProps, ReactNode } from "react";
import { cn } from "../lib/cn";
import Icon from "./Icon";

type Step = {
  label: ReactNode;
  accessibleLabel?: string;
  complete?: boolean;
  disabled?: boolean;
};

type StepsProps = Omit<ComponentProps<"ol">, "onSelect" | "children"> & {
  items: readonly Step[];
  current: number | null;
  disabled?: boolean;
  onSelect: (index: number) => void;
};

export function Steps({ items, current, onSelect, disabled, className, ...props }: StepsProps) {
  return (
    <ol
      data-slot="steps"
      {...props}
      className={cn(
        "steps mb-6 grid list-none grid-cols-4 gap-2 p-0 max-narrow:grid-cols-2",
        disabled && "opacity-60",
        className,
      )}
    >
      {items.map((item, index) => {
        const isCurrent = index === current;
        const isComplete = Boolean(item.complete);
        return (
          <li key={index} className="flex min-w-0">
            <button
              type="button"
              className={cn(
                "flex w-full items-center gap-2 rounded-none border-0 border-b-2 border-line bg-transparent px-1.5 py-2.5 text-left text-label font-medium text-muted hover:not-disabled:border-brand hover:not-disabled:bg-transparent hover:not-disabled:text-brand-dark disabled:opacity-100",
                isCurrent && "current border-brand bg-transparent text-brand-dark",
                isComplete && !isCurrent && "complete text-green",
              )}
              aria-current={isCurrent ? "step" : undefined}
              aria-label={item.accessibleLabel}
              disabled={disabled || item.disabled}
              onClick={() => onSelect(index)}
            >
              <span
                aria-hidden="true"
                className={cn(
                  "step-number grid size-6 shrink-0 place-items-center rounded-full bg-surface-sunken text-meta [&_svg]:animate-confirm",
                  isCurrent && "bg-brand text-surface",
                  isComplete && !isCurrent && "bg-green-soft text-green",
                )}
              >
                {item.complete ? <Icon name="check" size={14} /> : index + 1}
              </span>{" "}
              <span className="min-w-0 truncate">{item.label}</span>
            </button>
          </li>
        );
      })}
    </ol>
  );
}
