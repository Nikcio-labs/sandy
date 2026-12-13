import type { ReactNode } from "react";

export type OptionCardProps = {
  type?: "radio" | "checkbox";
  name?: string;
  value?: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
  /** Keep `.option` or `.tool-option` chrome while sharing the input semantics. */
  variant?: "option" | "tool";
  /** Extra label classes such as context-specific row hooks. */
  className?: string;
  title?: ReactNode;
  description?: ReactNode;
  /** Extra content at the end of the card, such as an info tip. */
  trailing?: ReactNode;
  /** Fully custom body; replaces `title`/`description`. */
  children?: ReactNode;
};

/**
 * A selectable card backed by a real radio/checkbox input. The native control
 * stays in the DOM (hidden by the shared card styles) so keyboard and form
 * semantics are unchanged.
 */
export function OptionCard({
  type = "checkbox",
  name,
  value,
  checked,
  onChange,
  disabled,
  variant = "option",
  className,
  title,
  description,
  trailing,
  children,
}: OptionCardProps) {
  return (
    <label
      className={[
        variant === "tool" ? "tool-option" : "option",
        checked ? "selected" : "",
        className,
      ]
        .filter(Boolean)
        .join(" ")}
    >
      <input
        type={type}
        name={name}
        value={value}
        checked={checked}
        disabled={disabled}
        onChange={(event) => onChange(event.target.checked)}
      />
      {children ?? (
        <span className="option-body">
          <span className="option-title">{title}</span>
          {description && <span className="help intro">{description}</span>}
        </span>
      )}
      {trailing}
    </label>
  );
}
