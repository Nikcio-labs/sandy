import { useId, useState, type InputHTMLAttributes, type ReactNode, type Ref } from "react";
import { Button } from "./Button";
import Icon from "./Icon";
import { FieldFeedback, fieldStateClass, useFieldValidation } from "./Field";
import type { FieldValidation, FieldValidator } from "../lib/validation";

export function SecretInput({
  inputRef,
  className,
  autoComplete = "new-password",
  disabled,
  ...props
}: Omit<InputHTMLAttributes<HTMLInputElement>, "type"> & {
  inputRef?: Ref<HTMLInputElement>;
}) {
  const [visible, setVisible] = useState(false);

  return (
    <span className={className ? `secret-input ${className}` : "secret-input"}>
      <input
        {...props}
        ref={inputRef}
        type={visible ? "text" : "password"}
        autoComplete={autoComplete}
        disabled={disabled}
      />
      <Button
        variant="icon" className="secret-toggle"
        disabled={disabled}
        aria-label={visible ? "Hide value" : "Show value"}
        aria-pressed={visible}
        // Keep pointer focus where it is instead of moving it onto the toggle button.
        onPointerDown={(event) => event.preventDefault()}
        onMouseDown={(event) => event.preventDefault()}
        onClick={() => setVisible((current) => !current)}
      >
        <Icon name={visible ? "eye-off" : "eye"} size={16} />
      </Button>
    </span>
  );
}

export function SecretField({
  label,
  help,
  id: providedId,
  validation: providedValidation,
  validate,
  showValidation,
  containerClassName,
  feedbackClassName,
  ...props
}: Omit<InputHTMLAttributes<HTMLInputElement>, "type"> & {
  label: string;
  help?: ReactNode;
  inputRef?: Ref<HTMLInputElement>;
  validation?: FieldValidation;
  validate?: FieldValidator;
  showValidation?: boolean;
  containerClassName?: string;
  feedbackClassName?: string;
}) {
  const generatedId = useId();
  const inputId = providedId ?? generatedId;
  const helpId = help ? `${inputId}-help` : undefined;
  const feedbackId = `${inputId}-feedback`;
  const { validation, markTouched } = useFieldValidation(
    String(props.value ?? ""),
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
    <div className={["field", containerClassName, stateClass.trim()].filter(Boolean).join(" ")}>
      <label htmlFor={inputId}>{label}</label>
      <SecretInput
        {...props}
        id={inputId}
        aria-invalid={active?.state === "invalid" || undefined}
        aria-describedby={describedBy}
        onChange={(event) => {
          markTouched();
          props.onChange?.(event);
        }}
        onBlur={(event) => {
          markTouched();
          props.onBlur?.(event);
        }}
      />
      {help && (
        <span className="help" id={helpId}>
          {help}
        </span>
      )}
      <FieldFeedback id={feedbackId} validation={active} className={feedbackClassName} />
    </div>
  );
}
