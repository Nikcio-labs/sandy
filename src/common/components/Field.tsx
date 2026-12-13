import { useState } from "react";
import Icon from "./Icon";
import type { FieldValidation, FieldValidator } from "../lib/validation";

export type { FieldValidation } from "../lib/validation";

/**
 * Validation is live from the first edit, and on mount only when the caller
 * opts in (for example after a submit attempt). That keeps prefilled forms
 * calm while still flagging every change as the user makes it.
 */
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

/**
 * The status line under a field. Invalid values announce immediately (they
 * block the form), while a valid value is only a quiet confirmation.
 */
export function FieldFeedback({
  id,
  validation,
  className,
}: {
  id?: string;
  validation?: FieldValidation;
  className?: string;
}) {
  if (!validation || validation.state === "neutral") return null;
  // A valid value is already visible as the green border; only an explicit
  // success message earns a line of text. Errors always explain themselves.
  if (validation.state === "valid" && !validation.message) return null;
  const message =
    validation.message ?? (validation.state === "valid" ? "Valid" : "Enter a valid value.");
  const classes = ["field-feedback", validation.state, className].filter(Boolean).join(" ");
  return (
    <span id={id} className={classes} role={validation.state === "invalid" ? "alert" : "status"}>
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
