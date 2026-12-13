import { useId } from "react";
import type { InputHTMLAttributes, ReactNode } from "react";
import { FieldFeedback, fieldStateClass, useFieldValidation } from "./Field";
import type { FieldValidation, FieldValidator } from "../lib/validation";

type NativeInputProps = Omit<InputHTMLAttributes<HTMLInputElement>, "id">;

export type PathFieldProps = NativeInputProps & {
  id?: string;
  label?: ReactNode;
  hideLabel?: boolean;
  help?: ReactNode;
  validation?: FieldValidation;
  validate?: FieldValidator;
  showValidation?: boolean;
  /** Button text; the caller supplies the picker action. */
  browseLabel?: string;
  /** Button content override, for example a spinner while the picker is open. */
  browseContent?: ReactNode;
  onBrowse: () => void;
  browseDisabled?: boolean;
  containerClassName?: string;
  /** Extra class on the `.path-row` wrapper, for card-specific spacing. */
  pathRowClassName?: string;
  feedbackClassName?: string;
};

/**
 * A text field paired with a picker button. The button is deliberately part
 * of the field so the row keeps one baseline and one validation message.
 */
export function PathField({
  id: providedId,
  label,
  hideLabel,
  help,
  validation: providedValidation,
  validate,
  showValidation,
  browseLabel = "Browse…",
  browseContent,
  onBrowse,
  browseDisabled,
  containerClassName,
  pathRowClassName,
  feedbackClassName,
  className,
  value,
  onChange,
  onBlur,
  ...props
}: PathFieldProps) {
  const generatedId = useId();
  const inputId = providedId ?? generatedId;
  const helpId = help ? `${inputId}-help` : undefined;
  const feedbackId = `${inputId}-feedback`;
  const { validation, markTouched } = useFieldValidation(
    String(value ?? ""),
    validate,
    showValidation,
  );
  const active = providedValidation ?? validation;
  const stateClass = fieldStateClass(active);
  const describedBy =
    [props["aria-describedby"], helpId, active ? feedbackId : undefined]
      .filter(Boolean)
      .join(" ") || undefined;

  return (
    <div
      className={["field", containerClassName, stateClass.trim()].filter(Boolean).join(" ")}
    >
      {label && (
        <label htmlFor={inputId} className={hideLabel ? "sr-only" : undefined}>
          {label}
        </label>
      )}
      <div className={["path-row", pathRowClassName].filter(Boolean).join(" ")}>
        <input
          {...props}
          id={inputId}
          className={className}
          value={value}
          aria-invalid={active?.state === "invalid" || undefined}
          aria-describedby={describedBy}
          onChange={(event) => {
            markTouched();
            onChange?.(event);
          }}
          onBlur={(event) => {
            markTouched();
            onBlur?.(event);
          }}
        />
        <button type="button" className="btn" disabled={browseDisabled} onClick={onBrowse}>
          {browseContent ?? browseLabel}
        </button>
      </div>
      {help && (
        <span className="help" id={helpId}>
          {help}
        </span>
      )}
      <FieldFeedback id={feedbackId} validation={active} className={feedbackClassName} />
    </div>
  );
}
