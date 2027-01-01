import {
  useCallback,
  useId,
  useLayoutEffect,
  useRef,
  type ReactNode,
  type RefObject,
  type TextareaHTMLAttributes,
} from "react";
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
  autoGrow?: boolean;
  maxRows?: number;
  mono?: boolean;
};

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

  const area = (
    <textarea
      {...props}
      data-slot="textarea"
      ref={areaRef}
      id={inputId}
      className={cn(
        fieldControlClasses,
        "field-textarea resize-y leading-normal placeholder:text-faint placeholder:opacity-100",
        autoGrow && "field-auto resize-none overflow-y-auto",
        mono && "field-mono whitespace-pre-wrap font-mono text-meta leading-[1.6] [overflow-wrap:anywhere] [tab-size:2]",
        fieldControlStateClasses(active),
        className,
      )}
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
        data-slot="field"
        className={cn(fieldContainerClasses, "field-bare mb-0 gap-1", stateClass, containerClassName)}
      >
        {area}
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
      {area}
      {help && (
        <span className="help mt-2 block text-body-sm font-normal leading-relaxed text-muted [overflow-wrap:anywhere]" id={helpId}>
          {help}
        </span>
      )}
      <FieldFeedback id={feedbackId} validation={active} className={feedbackClassName} />
    </div>
  );
}
