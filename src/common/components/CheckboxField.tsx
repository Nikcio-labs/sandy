import { useId, type InputHTMLAttributes, type ReactNode } from "react";
import { cn } from "../lib/cn";
import { FieldFeedback, hasFieldFeedback } from "./Field";
import type { FieldValidation } from "../lib/validation";

type NativeChoiceProps = Omit<InputHTMLAttributes<HTMLInputElement>, "id" | "type">;

export type CheckboxFieldProps = NativeChoiceProps & {
  id?: string;
  label?: ReactNode;
  children?: ReactNode;
  help?: ReactNode;
  validation?: FieldValidation;
  className?: string;
  containerClassName?: string;
  feedbackClassName?: string;
};

export type RadioFieldProps = CheckboxFieldProps;

function ChoiceField({
  type,
  id: providedId,
  label,
  children,
  help,
  validation,
  className,
  containerClassName,
  feedbackClassName,
  ...props
}: CheckboxFieldProps & { type: "checkbox" | "radio" }) {
  const generatedId = useId();
  const inputId = providedId ?? generatedId;
  const helpId = help ? `${inputId}-help` : undefined;
  const feedbackId = `${inputId}-feedback`;
  const describedBy =
    [props["aria-describedby"], helpId, hasFieldFeedback(validation) ? feedbackId : undefined]
      .filter(Boolean)
      .join(" ") || undefined;

  const row = (
    <label
      data-slot={`${type}-field`}
      htmlFor={inputId}
      className={cn(
        "check inline-flex min-h-[36px] cursor-pointer items-center gap-2 text-body-sm font-medium leading-normal has-[input:disabled]:cursor-not-allowed has-[input:disabled]:text-muted",
        className,
      )}
    >
      <input
        {...props}
        data-slot={type}
        id={inputId}
        type={type}
        aria-invalid={validation?.state === "invalid" || undefined}
        aria-describedby={describedBy}
      />
      {children ?? label}
    </label>
  );

  if (!help && !validation && !containerClassName) return row;

  return (
    <div className={cn("inline-flex flex-col gap-1", containerClassName)}>
      {row}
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

export function CheckboxField(props: CheckboxFieldProps) {
  return <ChoiceField {...props} type="checkbox" />;
}

export function RadioField(props: RadioFieldProps) {
  return <ChoiceField {...props} type="radio" />;
}
