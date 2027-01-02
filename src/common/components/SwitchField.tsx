import { Switch as UiSwitch, SwitchThumb } from "@ui-sdk/react/switch";
import { useId, type ReactNode } from "react";
import { cn } from "../lib/cn";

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

/** The app's switch control backed by @ui-sdk/react/switch. */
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

  const control = (
    <UiSwitch
      data-slot="switch"
      id={id}
      checked={checked}
      disabled={disabled}
      aria-label={ariaLabel}
      onCheckedChange={(next) => onChange(next)}
      className={cn(
        "switch inline-flex h-[22px] w-[38px] shrink-0 cursor-pointer items-center rounded-pill border-0 bg-field-border p-[3px] transition-colors duration-hover ease-hover disabled:cursor-not-allowed disabled:opacity-55 aria-checked:bg-brand",
      )}
    >
      <SwitchThumb
        data-slot="switch-thumb"
        className={cn(
          "block size-4 rounded-full bg-surface transition-transform duration-panel ease-in-out",
          checked && "translate-x-4",
        )}
      />
    </UiSwitch>
  );

  if (!label) return control;

  return (
    <label
      data-slot="switch-row"
      className={cn(
        "switch-row inline-flex cursor-pointer select-none items-center gap-2 text-meta font-mid text-muted has-[button:disabled]:cursor-not-allowed",
        disabled && "cursor-not-allowed",
        className,
      )}
      htmlFor={id}
    >
      <span>{label}</span>
      {control}
    </label>
  );
}
