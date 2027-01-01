import { useId, type InputHTMLAttributes, type ReactNode } from "react";
import { cn } from "../lib/cn";
import { Button } from "./Button";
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

export type PathFieldProps = NativeInputProps & {
  id?: string;
  label?: ReactNode;
  hideLabel?: boolean;
  help?: ReactNode;
  validation?: FieldValidation;
  validate?: FieldValidator;
  showValidation?: boolean;
  browseLabel?: string;
  browseContent?: ReactNode;
  onBrowse: () => void;
  browseDisabled?: boolean;
  containerClassName?: string;
  pathRowClassName?: string;
  feedbackClassName?: string;
};

/** A text field paired with a picker button. */
export function PathField({
  id: providedId,
  label,
  hideLabel,
  help,
  validation: providedValidation,
  validate,
  showValidation,
  browseLabel = "Browse…",
  browseContent,
  onBrowse,
  browseDisabled,
  containerClassName,
  pathRowClassName,
  feedbackClassName,
  className,
  value,
  onChange,
  onBlur,
  ...props
}: PathFieldProps) {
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

  return (
    <div data-slot="field" className={cn(fieldContainerClasses, stateClass, containerClassName)}>
      {label && (
        <label htmlFor={inputId} className={hideLabel ? "sr-only" : undefined}>
          {label}
        </label>
      )}
      <div className={cn("path-row -mt-[7px] flex items-center gap-2", pathRowClassName)}>
        <input
          {...props}
          data-slot="input"
          id={inputId}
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
        <Button className="shrink-0" disabled={browseDisabled} onClick={onBrowse}>
          {browseContent ?? browseLabel}
        </Button>
      </div>
      {help && (
        <span className="help mt-2 block text-body-sm font-normal leading-relaxed text-muted [overflow-wrap:anywhere]" id={helpId}>
          {help}
        </span>
      )}
      <FieldFeedback id={feedbackId} validation={active} className={feedbackClassName} />
    </div>
  );
}
