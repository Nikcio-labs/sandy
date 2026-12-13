import { useCallback, useId, useLayoutEffect, useRef } from "react";
import type { ReactNode, RefObject, TextareaHTMLAttributes } from "react";
import { FieldFeedback, fieldStateClass, useFieldValidation } from "./Field";
import type { FieldValidation, FieldValidator } from "../lib/validation";

type NativeTextAreaProps = Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, "id">;

export type TextAreaFieldProps = NativeTextAreaProps & {
  id?: string;
  label?: ReactNode;
  hideLabel?: boolean;
  help?: ReactNode;
  validation?: FieldValidation;
  validate?: FieldValidator;
  showValidation?: boolean;
  containerClassName?: string;
  feedbackClassName?: string;
  /** Size the control to its content instead of scrolling inside a fixed box. */
  autoGrow?: boolean;
  /** Cap the grown height in rows; content past it scrolls. */
  maxRows?: number;
  /** Render code-like text with the shared monospace style. */
  mono?: boolean;
};

/**
 * Textareas have no intrinsic height beyond their `rows`, so multi-line values
 * such as a JSON setting clip as soon as they grow. Measuring on every edit and
 * whenever the control's width changes keeps the height right. The observer
 * watches width only: refitting on the height this hook just set would loop.
 */
function useAutoGrow(
  elementRef: RefObject<HTMLTextAreaElement | null>,
  enabled: boolean,
  rows: number | undefined,
  maxRows: number | undefined,
  value: string | undefined,
) {
  const fit = useCallback(() => {
    const node = elementRef.current;
    if (!node || !enabled) return;
    node.style.height = "auto";
    const styles = getComputedStyle(node);
    const lineHeight = Number.parseFloat(styles.lineHeight) || 20;
    const verticalPadding =
      Number.parseFloat(styles.paddingTop) + Number.parseFloat(styles.paddingBottom);
    const border =
      Number.parseFloat(styles.borderTopWidth) + Number.parseFloat(styles.borderBottomWidth);
    const min = (rows ?? 1) * lineHeight + verticalPadding + border;
    const max = maxRows ? maxRows * lineHeight + verticalPadding + border : Number.POSITIVE_INFINITY;
    const next = Math.min(Math.max(node.scrollHeight + border, min), max);
    if (Math.abs(node.getBoundingClientRect().height - next) > 0.5) {
      node.style.height = `${next}px`;
    }
  }, [elementRef, enabled, maxRows, rows]);

  useLayoutEffect(() => {
    fit();
  }, [fit, value]);

  useLayoutEffect(() => {
    const node = elementRef.current;
    if (!enabled || !node || typeof ResizeObserver === "undefined") return;
    let lastWidth = node.getBoundingClientRect().width;
    const observer = new ResizeObserver(() => {
      const width = node.getBoundingClientRect().width;
      if (Math.abs(width - lastWidth) < 0.5) return;
      lastWidth = width;
      fit();
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, [elementRef, enabled, fit]);
}

export function TextAreaField({
  id: providedId,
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
  rows,
  autoGrow,
  maxRows,
  mono,
  ...props
}: TextAreaFieldProps) {
  const generatedId = useId();
  const inputId = providedId ?? generatedId;
  const helpId = help ? `${inputId}-help` : undefined;
  const feedbackId = `${inputId}-feedback`;
  const areaRef = useRef<HTMLTextAreaElement>(null);
  const { validation, markTouched } = useFieldValidation(
    String(value ?? ""),
    validate,
    showValidation,
  );
  useAutoGrow(areaRef, Boolean(autoGrow), rows, maxRows, String(value ?? ""));
  const active = providedValidation ?? validation;
  const stateClass = fieldStateClass(active);
  const describedBy =
    [props["aria-describedby"], helpId, active ? feedbackId : undefined]
      .filter(Boolean)
      .join(" ") || undefined;
  const areaClassName =
    [
      "field-textarea",
      mono ? "field-mono" : "",
      autoGrow ? "field-auto" : "",
      className,
      stateClass.trim(),
    ]
      .filter(Boolean)
      .join(" ") || undefined;

  const area = (
    <textarea
      {...props}
      ref={areaRef}
      id={inputId}
      className={areaClassName}
      rows={rows}
      value={value}
      spellCheck={props.spellCheck ?? (mono ? false : undefined)}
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
    if (!validate && !providedValidation) return area;
    return (
      <div
        className={["field", "field-bare", containerClassName, stateClass.trim()]
          .filter(Boolean)
          .join(" ")}
      >
        {area}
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
      {area}
      {help && (
        <span className="help" id={helpId}>
          {help}
        </span>
      )}
      <FieldFeedback id={feedbackId} validation={active} className={feedbackClassName} />
    </div>
  );
}
