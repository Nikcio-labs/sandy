import { useId, useState, type InputHTMLAttributes, type ReactNode, type Ref } from "react";
import { cn } from "../lib/cn";
import { Button } from "./Button";
import Icon from "./Icon";
import {
  FieldFeedback,
  fieldContainerClasses,
  fieldControlClasses,
  fieldControlStateClasses,
  fieldStateClass,
  useFieldValidation,
} from "./Field";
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
          props["aria-invalid"] && "is-invalid border-red bg-red-soft focus-visible:outline-red",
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
    <div data-slot="field" className={cn(fieldContainerClasses, stateClass, containerClassName)}>
      <label htmlFor={inputId}>{label}</label>
      <SecretInput
        {...props}
        id={inputId}
        className={fieldControlStateClasses(active) ? undefined : undefined}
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
        <span className="help mt-2 block text-body-sm font-normal leading-relaxed text-muted [overflow-wrap:anywhere]" id={helpId}>
          {help}
        </span>
      )}
      <FieldFeedback id={feedbackId} validation={active} className={feedbackClassName} />
    </div>
  );
}
