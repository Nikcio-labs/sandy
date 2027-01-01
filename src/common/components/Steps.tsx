import type { ComponentProps, ReactNode } from "react";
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
    <ol {...props} className={["steps", className].filter(Boolean).join(" ")}>
      {items.map((item, index) => (
        <li key={index}>
          <button
            type="button"
            className={[index === current && "current", item.complete && "complete"].filter(Boolean).join(" ") || undefined}
            aria-current={index === current ? "step" : undefined}
            aria-label={item.accessibleLabel}
            disabled={disabled || item.disabled}
            onClick={() => onSelect(index)}
          >
            <span className="step-number">
              {item.complete ? <Icon name="check" size={14} /> : index + 1}
            </span>{" "}
            <span>{item.label}</span>
          </button>
        </li>
      ))}
    </ol>
  );
}
