import { useId, type InputHTMLAttributes, type ReactNode } from "react";
import { cn } from "../lib/cn";
import { FieldFeedback } from "./Field";
import type { FieldValidation } from "../lib/validation";

type NativeCheckboxProps = Omit<InputHTMLAttributes<HTMLInputElement>, "id" | "type">;

export type CheckboxFieldProps = NativeCheckboxProps & {
  id?: string;
  label?: ReactNode;
  children?: ReactNode;
  help?: ReactNode;
  validation?: FieldValidation;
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
    <label
      data-slot="checkbox-field"
      htmlFor={inputId}
      className={cn(
        "check inline-flex min-h-[36px] cursor-pointer items-center gap-2 text-body-sm font-medium leading-normal",
        className,
      )}
    >
      <input
        {...props}
        data-slot="checkbox"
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
        <span className="help mt-2 block text-body-sm font-normal leading-relaxed text-muted [overflow-wrap:anywhere]" id={helpId}>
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
    <label
      data-slot="radio-field"
      htmlFor={inputId}
      className={cn(
        "check inline-flex min-h-[36px] cursor-pointer items-center gap-2 text-body-sm font-medium leading-normal",
        className,
      )}
    >
      <input
        {...props}
        data-slot="radio"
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
        <span className="help mt-2 block text-body-sm font-normal leading-relaxed text-muted [overflow-wrap:anywhere]" id={helpId}>
          {help}
        </span>
      )}
      <FieldFeedback id={feedbackId} validation={validation} className={feedbackClassName} />
    </div>
  );
}
