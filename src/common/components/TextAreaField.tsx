import { useId } from "react";
import type { ReactNode, TextareaHTMLAttributes } from "react";
import { FieldFeedback, fieldStateClass, useFieldValidation } from "./Field";
import type { FieldValidation, FieldValidator } from "../lib/validation";

type NativeTextAreaProps = Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, "id">;

export type TextAreaFieldProps = NativeTextAreaProps & {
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

export function TextAreaField({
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
  ...props
}: TextAreaFieldProps) {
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
  const areaClassName = [className, stateClass.trim()].filter(Boolean).join(" ") || undefined;

  const area = (
    <textarea
      {...props}
      id={inputId}
      className={areaClassName}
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
  );

  if (!label && !help) {
    if (!validate && !providedValidation) return area;
    return (
      <div
        className={["field", "field-bare", containerClassName, stateClass.trim()]
          .filter(Boolean)
          .join(" ")}
      >
        {area}
        <FieldFeedback id={feedbackId} validation={active} className={feedbackClassName} />
      </div>
    );
  }

  return (
    <div className={["field", containerClassName, stateClass.trim()].filter(Boolean).join(" ")}>
      {label && (
        <label htmlFor={inputId} className={hideLabel ? "sr-only" : undefined}>
          {label}
        </label>
      )}
      {area}
      {help && (
        <span className="help" id={helpId}>
          {help}
        </span>
      )}
      <FieldFeedback id={feedbackId} validation={active} className={feedbackClassName} />
    </div>
  );
}
