import { useId, type InputHTMLAttributes, type ReactNode, type Ref } from "react";
import { cn } from "../lib/cn";
import {
  FieldFeedback,
  fieldContainerClasses,
  fieldControlClasses,
  fieldControlStateClasses,
  fieldStateClass,
  useFieldValidation,
} from "./Field";
import type { FieldValidation, FieldValidator } from "../lib/validation";

type NativeInputProps = Omit<InputHTMLAttributes<HTMLInputElement>, "id">;

export type TextFieldProps = NativeInputProps & {
  id?: string;
  inputRef?: Ref<HTMLInputElement>;
  label?: ReactNode;
  hideLabel?: boolean;
  help?: ReactNode;
  validation?: FieldValidation;
  validate?: FieldValidator;
  showValidation?: boolean;
  containerClassName?: string;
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

  const input = (
    <input
      {...props}
      data-slot="input"
      id={inputId}
      ref={inputRef}
      className={cn(fieldControlClasses, fieldControlStateClasses(active), className)}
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
        data-slot="field"
        className={cn(fieldContainerClasses, "field-bare mb-0 gap-1", stateClass, containerClassName)}
      >
        {input}
        <FieldFeedback id={feedbackId} validation={active} className={feedbackClassName} />
      </div>
    );
  }

  return (
    <div data-slot="field" className={cn(fieldContainerClasses, stateClass, containerClassName)}>
      {label && (
        <label htmlFor={inputId} className={hideLabel ? "sr-only" : undefined}>
          {label}
        </label>
      )}
      {input}
      {help && (
        <span className="help mt-2 block text-body-sm font-normal leading-relaxed text-muted [overflow-wrap:anywhere]" id={helpId}>
          {help}
        </span>
      )}
      <FieldFeedback id={feedbackId} validation={active} className={feedbackClassName} />
    </div>
  );
}
