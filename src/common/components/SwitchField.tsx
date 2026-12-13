import { useId } from "react";
import type { ReactNode } from "react";

export type SwitchFieldProps = {
  id?: string;
  /** Visible label placed before the switch; omit it when `aria-label` names the control. */
  label?: ReactNode;
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
  /** Extra class on the row (for example a settings-card toggle). */
  className?: string;
  "aria-label"?: string;
};

/**
 * The app's switch control. A button with `role="switch"` keeps the thumb
 * animation and pressed semantics consistent with the rest of the app.
 */
export function SwitchField({
  id: providedId,
  label,
  checked,
  onChange,
  disabled,
  className,
  "aria-label": ariaLabel,
}: SwitchFieldProps) {
  const generatedId = useId();
  const id = providedId ?? generatedId;

  const button = (
    <button
      id={id}
      type="button"
      role="switch"
      className="switch"
      aria-checked={checked}
      aria-label={ariaLabel}
      disabled={disabled}
      onClick={() => onChange(!checked)}
    >
      <span />
    </button>
  );

  if (!label) return button;

  return (
    <label className={["switch-row", className].filter(Boolean).join(" ")} htmlFor={id}>
      <span>{label}</span>
      {button}
    </label>
  );
}
