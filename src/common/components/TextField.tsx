import { useId } from "react";
import type { InputHTMLAttributes, ReactNode, Ref } from "react";
import { FieldFeedback, fieldStateClass, useFieldValidation } from "./Field";
import type { FieldValidation, FieldValidator } from "../lib/validation";

type NativeInputProps = Omit<InputHTMLAttributes<HTMLInputElement>, "id">;

export type TextFieldProps = NativeInputProps & {
  id?: string;
  inputRef?: Ref<HTMLInputElement>;
  label?: ReactNode;
  /** Keep the label for assistive technology but out of the visual layout. */
  hideLabel?: boolean;
  help?: ReactNode;
  validation?: FieldValidation;
  validate?: FieldValidator;
  showValidation?: boolean;
  /** Extra class on the `.field` wrapper (spans, widths, layout hooks). */
  containerClassName?: string;
  /** Extra class on the validation line, for callers with their own state style. */
  feedbackClassName?: string;
};

export function TextField({
  id: providedId,
  inputRef,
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
}: TextFieldProps) {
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
  const inputClassName = [className, stateClass.trim()].filter(Boolean).join(" ") || undefined;

  const input = (
    <input
      {...props}
      id={inputId}
      ref={inputRef}
      className={inputClassName}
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
    if (!validate && !providedValidation) return input;
    return (
      <div
        className={["field", "field-bare", containerClassName, stateClass.trim()]
          .filter(Boolean)
          .join(" ")}
      >
        {input}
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
      {input}
      {help && (
        <span className="help" id={helpId}>
          {help}
        </span>
      )}
      <FieldFeedback id={feedbackId} validation={active} className={feedbackClassName} />
    </div>
  );
}
