import { useId } from "react";
import type { ReactNode, SelectHTMLAttributes } from "react";
import { FieldFeedback, fieldStateClass, useFieldValidation } from "./Field";
import type { FieldValidation, FieldValidator } from "../lib/validation";

type NativeSelectProps = Omit<SelectHTMLAttributes<HTMLSelectElement>, "id">;

export type SelectFieldProps = NativeSelectProps & {
  id?: string;
  label?: ReactNode;
  hideLabel?: boolean;
  help?: ReactNode;
  validation?: FieldValidation;
  validate?: FieldValidator;
  showValidation?: boolean;
  containerClassName?: string;
  feedbackClassName?: string;
};

export function SelectField({
  id: providedId,
  label,
  hideLabel,
  help,
  validation: providedValidation,
  validate,
  showValidation,
  containerClassName,
  feedbackClassName,
  className,
  value,
  onChange,
  onBlur,
  children,
  ...props
}: SelectFieldProps) {
  const generatedId = useId();
  const selectId = providedId ?? generatedId;
  const helpId = help ? `${selectId}-help` : undefined;
  const feedbackId = `${selectId}-feedback`;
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
  const selectClassName = [className, stateClass.trim()].filter(Boolean).join(" ") || undefined;

  const select = (
    <select
      {...props}
      id={selectId}
      className={selectClassName}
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
    >
      {children}
    </select>
  );

  if (!label && !help) {
    if (!validate && !providedValidation) return select;
    return (
      <div
        className={["field", "field-bare", containerClassName, stateClass.trim()]
          .filter(Boolean)
          .join(" ")}
      >
        {select}
        <FieldFeedback id={feedbackId} validation={active} className={feedbackClassName} />
      </div>
    );
  }

  return (
    <div className={["field", containerClassName, stateClass.trim()].filter(Boolean).join(" ")}>
      {label && (
        <label htmlFor={selectId} className={hideLabel ? "sr-only" : undefined}>
          {label}
        </label>
      )}
      {select}
      {help && (
        <span className="help" id={helpId}>
          {help}
        </span>
      )}
      <FieldFeedback id={feedbackId} validation={active} className={feedbackClassName} />
    </div>
  );
}
