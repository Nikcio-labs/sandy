import { useId } from "react";
import type { InputHTMLAttributes, ReactNode } from "react";
import { FieldFeedback } from "./Field";
import type { FieldValidation } from "../lib/validation";

type NativeCheckboxProps = Omit<InputHTMLAttributes<HTMLInputElement>, "id" | "type">;

export type CheckboxFieldProps = NativeCheckboxProps & {
  id?: string;
  /** Plain text label; use `children` for richer content beside the box. */
  label?: ReactNode;
  children?: ReactNode;
  help?: ReactNode;
  validation?: FieldValidation;
  /** Extra class on the `.check` label (spacing and context-specific rows). */
  className?: string;
  containerClassName?: string;
  feedbackClassName?: string;
};

export function CheckboxField({
  id: providedId,
  label,
  children,
  help,
  validation,
  className,
  containerClassName,
  feedbackClassName,
  ...props
}: CheckboxFieldProps) {
  const generatedId = useId();
  const inputId = providedId ?? generatedId;
  const helpId = help ? `${inputId}-help` : undefined;
  const feedbackId = `${inputId}-feedback`;
  const describedBy =
    [props["aria-describedby"], helpId, validation ? feedbackId : undefined]
      .filter(Boolean)
      .join(" ") || undefined;

  const row = (
    <label htmlFor={inputId} className={["check", className].filter(Boolean).join(" ")}>
      <input
        {...props}
        id={inputId}
        type="checkbox"
        aria-invalid={validation?.state === "invalid" || undefined}
        aria-describedby={describedBy}
      />
      {children ?? label}
    </label>
  );

  if (!help && !validation && !containerClassName) return row;

  return (
    <div className={containerClassName}>
      {row}
      {help && (
        <span className="help" id={helpId}>
          {help}
        </span>
      )}
      <FieldFeedback id={feedbackId} validation={validation} className={feedbackClassName} />
    </div>
  );
}

type NativeRadioProps = Omit<InputHTMLAttributes<HTMLInputElement>, "id" | "type">;

export type RadioFieldProps = NativeRadioProps & {
  id?: string;
  label?: ReactNode;
  children?: ReactNode;
  help?: ReactNode;
  validation?: FieldValidation;
  className?: string;
  containerClassName?: string;
  feedbackClassName?: string;
};

export function RadioField({
  id: providedId,
  label,
  children,
  help,
  validation,
  className,
  containerClassName,
  feedbackClassName,
  ...props
}: RadioFieldProps) {
  const generatedId = useId();
  const inputId = providedId ?? generatedId;
  const helpId = help ? `${inputId}-help` : undefined;
  const feedbackId = `${inputId}-feedback`;
  const describedBy =
    [props["aria-describedby"], helpId, validation ? feedbackId : undefined]
      .filter(Boolean)
      .join(" ") || undefined;

  const row = (
    <label htmlFor={inputId} className={["check", className].filter(Boolean).join(" ")}>
      <input
        {...props}
        id={inputId}
        type="radio"
        aria-invalid={validation?.state === "invalid" || undefined}
        aria-describedby={describedBy}
      />
      {children ?? label}
    </label>
  );

  if (!help && !validation && !containerClassName) return row;

  return (
    <div className={containerClassName}>
      {row}
      {help && (
        <span className="help" id={helpId}>
          {help}
        </span>
      )}
      <FieldFeedback id={feedbackId} validation={validation} className={feedbackClassName} />
    </div>
  );
}
