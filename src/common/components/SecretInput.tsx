import { useId, useState, type InputHTMLAttributes, type ReactNode, type Ref } from "react";
import { cn } from "../lib/cn";
import { Button } from "./Button";
import Icon from "./Icon";
import {
  Field,
  fieldControlClasses,
  fieldControlStateClasses,
  hasFieldFeedback,
  useFieldValidation,
} from "./Field";
import type { FieldValidation, FieldValidator } from "../lib/validation";

export function SecretInput({
  inputRef,
  className,
  autoComplete = "new-password",
  disabled,
  validation,
  ...props
}: Omit<InputHTMLAttributes<HTMLInputElement>, "type"> & {
  inputRef?: Ref<HTMLInputElement>;
  validation?: FieldValidation;
}) {
  const [visible, setVisible] = useState(false);

  return (
    <span data-slot="secret-input" className={cn("secret-input relative flex items-center", className)}>
      <input
        {...props}
        ref={inputRef}
        type={visible ? "text" : "password"}
        autoComplete={autoComplete}
        disabled={disabled}
        className={cn(
          fieldControlClasses,
          "pr-10",
          fieldControlStateClasses(validation) ||
            ((props["aria-invalid"] === true || props["aria-invalid"] === "true") &&
              "is-invalid border-red bg-red-soft focus-visible:outline-red"),
        )}
      />
      <Button
        variant="icon"
        className="secret-toggle absolute right-1 size-[30px] p-[5px]"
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
  hideLabel,
  help,
  id: providedId,
  validation: providedValidation,
  validate,
  showValidation,
  containerClassName,
  feedbackClassName,
  ...props
}: Omit<InputHTMLAttributes<HTMLInputElement>, "type"> & {
  label?: ReactNode;
  hideLabel?: boolean;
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
  const describedBy =
    [props["aria-describedby"], helpId, hasFieldFeedback(active) ? feedbackId : undefined]
      .filter(Boolean)
      .join(" ") || undefined;

  return (
    <Field
      htmlFor={inputId}
      label={label}
      hideLabel={hideLabel}
      help={help}
      helpId={helpId}
      validation={active}
      feedbackId={feedbackId}
      className={containerClassName}
      feedbackClassName={feedbackClassName}
    >
      <SecretInput
        {...props}
        id={inputId}
        validation={active}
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
    </Field>
  );
}
