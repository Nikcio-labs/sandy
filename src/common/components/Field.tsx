import { useState, type ReactNode } from "react";
import { cn } from "../lib/cn";
import Icon from "./Icon";
import type { FieldValidation, FieldValidator } from "../lib/validation";

export type { FieldValidation } from "../lib/validation";

export const fieldControlClasses =
  "w-full max-w-none min-w-0 h-auto px-field-x py-field-y text-body-sm font-normal border border-field-border rounded-md text-ink bg-surface read-only:bg-surface-soft disabled:bg-field-disabled disabled:text-muted disabled:cursor-not-allowed aria-disabled:bg-field-disabled aria-disabled:text-muted aria-disabled:cursor-not-allowed";

export const fieldContainerClasses =
  "field flex min-w-0 flex-col gap-1.5 mb-[14px] text-body-sm font-semibold text-ink";

/** Validation is live from the first edit, and on mount only when the caller opts in. */
export function useFieldValidation(
  value: string,
  validate: FieldValidator | undefined,
  showValidation: boolean | undefined,
) {
  const [touched, setTouched] = useState(false);
  const visible = touched || Boolean(showValidation);
  return {
    validation: validate && visible ? validate(value) : undefined,
    markTouched: () => setTouched(true),
  };
}

/** Whether FieldFeedback will render a live message node for this validation result. */
export function hasFieldFeedback(validation?: FieldValidation): boolean {
  if (!validation || validation.state === "neutral") return false;
  if (validation.state === "valid" && !validation.message) return false;
  return true;
}

/** The status line under a field. */
export function FieldFeedback({
  id,
  validation,
  className,
}: {
  id?: string;
  validation?: FieldValidation;
  className?: string;
}) {
  if (!hasFieldFeedback(validation) || !validation) return null;
  const message =
    validation.message ?? (validation.state === "valid" ? "Valid" : "Enter a valid value.");
  return (
    <span
      data-slot="field-feedback"
      id={id}
      className={cn(
        "field-feedback mt-0.5 flex items-start gap-1.5 text-meta font-medium leading-[1.4] [&_svg]:mt-0.5 [&_svg]:shrink-0",
        validation.state === "valid" ? "valid text-green" : "invalid text-red",
        className,
      )}
      role={validation.state === "invalid" ? "alert" : "status"}
    >
      <Icon name={validation.state === "valid" ? "check" : "close"} size={13} />
      {message}
    </span>
  );
}

/** Classes shared by every field wrapper so the CSS can tint the control. */
export function fieldStateClass(validation?: FieldValidation) {
  if (validation?.state === "invalid") return " is-invalid";
  if (validation?.state === "valid") return " is-valid";
  return "";
}

export function fieldControlStateClasses(validation?: FieldValidation) {
  if (validation?.state === "invalid")
    return "is-invalid border-red bg-red-soft focus-visible:outline-red";
  if (validation?.state === "valid") return "is-valid border-green";
  return "";
}

export type FieldProps = {
  htmlFor?: string;
  label?: ReactNode;
  labelId?: string;
  hideLabel?: boolean;
  help?: ReactNode;
  helpId?: string;
  validation?: FieldValidation;
  feedbackId?: string;
  bare?: boolean;
  className?: string;
  feedbackClassName?: string;
  children: ReactNode;
};

/** Shared wrapper for labeled controls, help text, and live validation feedback. */
export function Field({
  htmlFor,
  label,
  labelId,
  hideLabel,
  help,
  helpId,
  validation,
  feedbackId,
  bare,
  className,
  feedbackClassName,
  children,
}: FieldProps) {
  return (
    <div
      data-slot="field"
      className={cn(
        fieldContainerClasses,
        bare && "field-bare mb-0 gap-1",
        fieldStateClass(validation),
        className,
      )}
    >
      {label && (
        <label id={labelId} htmlFor={htmlFor} className={hideLabel ? "sr-only" : undefined}>
          {label}
        </label>
      )}
      {children}
      {help && (
        <span
          className="help block text-body-sm font-normal leading-relaxed text-muted [overflow-wrap:anywhere]"
          id={helpId}
        >
          {help}
        </span>
      )}
      <FieldFeedback id={feedbackId} validation={validation} className={feedbackClassName} />
    </div>
  );
}
