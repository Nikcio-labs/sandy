import type { ReactNode } from "react";
import { cn } from "../lib/cn";
import Icon from "./Icon";

export function OptionCardBody({
  variant = "option",
  className,
  children,
}: {
  variant?: "option" | "tool";
  className?: string;
  children: ReactNode;
}) {
  return (
    <span
      data-slot="option-card-body"
      className={cn(
        variant === "tool"
          ? "tool-option-body flex min-w-0 flex-1 flex-col gap-1"
          : "option-body flex min-w-0 flex-1 flex-col gap-2",
        className,
      )}
    >
      {children}
    </span>
  );
}

export function OptionCardTitle({
  variant = "option",
  className,
  children,
}: {
  variant?: "option" | "tool";
  className?: string;
  children: ReactNode;
}) {
  return (
    <span
      data-slot="option-card-title"
      className={cn(
        variant === "tool"
          ? "tool-option-head flex flex-wrap items-center gap-1.5 [&_strong]:font-display [&_strong]:text-label [&_strong]:font-semibold [&_strong]:[overflow-wrap:anywhere]"
          : "option-title flex flex-wrap items-center gap-2 text-body-sm font-semibold leading-normal [overflow-wrap:anywhere]",
        className,
      )}
    >
      {children}
    </span>
  );
}

export type OptionCardProps = {
  type?: "radio" | "checkbox";
  name?: string;
  value?: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
  variant?: "option" | "tool";
  className?: string;
  title?: ReactNode;
  description?: ReactNode;
  trailing?: ReactNode;
  children?: ReactNode;
};

/** A selectable card backed by a real radio/checkbox input. */
export function OptionCard({
  type = "checkbox",
  name,
  value,
  checked,
  onChange,
  disabled,
  variant = "option",
  className,
  title,
  description,
  trailing,
  children,
}: OptionCardProps) {
  const isTool = variant === "tool";
  return (
    <label
      data-slot="option-card"
      data-variant={variant}
      data-selected={checked || undefined}
      className={cn(
        isTool
          ? "tool-option relative flex cursor-pointer items-start gap-2.5 rounded-lg border border-line-strong bg-surface px-[13px] py-3 text-left shadow-panel transition-[scale,transform,background-color,border-color] duration-hover ease-hover focus-within:focus-ring"
          : "option relative flex cursor-pointer items-start gap-2 rounded-lg border border-line-strong bg-surface p-[13px] text-left shadow-panel transition-[scale,transform,background-color,border-color] duration-hover ease-hover focus-within:focus-ring",
        checked
          ? "selected border-brand bg-brand-faint shadow-[inset_0_0_0_1px_var(--brand)]"
          : "hover:not-has-[input:disabled]:border-brand-border",
        disabled && "disabled cursor-not-allowed opacity-60",
        !disabled &&
          "motion-safe:active:scale-[0.99] motion-safe:active:duration-press motion-safe:active:ease-out",
        className,
      )}
    >
      <input
        type={type}
        name={name}
        value={value}
        checked={checked}
        disabled={disabled}
        onChange={(event) => onChange(event.target.checked)}
        className="pointer-events-none absolute size-[1px] opacity-0"
      />
      {isTool && (
        <span
          className={cn(
            "tool-check mt-0.5 grid size-[22px] shrink-0 place-items-center rounded-sm border transition-[background-color,border-color,color] duration-hover ease-hover",
            checked
              ? "border-brand bg-brand text-surface"
              : "border-line-strong bg-surface-soft text-muted",
          )}
          aria-hidden="true"
        >
          <Icon name={checked ? "check" : "plus"} size={13} />
        </span>
      )}
      {children ?? (
        <OptionCardBody variant={variant}>
          <OptionCardTitle variant={variant}>
            {isTool ? <strong>{title}</strong> : title}
          </OptionCardTitle>
          {description && (
            <span
              className={cn(
                isTool
                  ? "help tool-option-desc m-0 line-clamp-2 text-meta leading-[1.45] text-muted"
                  : "help intro m-0 text-body-sm font-normal leading-normal text-muted",
              )}
            >
              {description}
            </span>
          )}
        </OptionCardBody>
      )}
      {isTool ? (
        trailing
      ) : (
        <span className="ml-auto flex shrink-0 flex-col items-end justify-between self-stretch gap-2">
          {trailing}
          <span
            aria-hidden="true"
            className={cn(
              "mt-auto flex size-4 shrink-0 items-center justify-center text-brand-dark transition-[opacity,scale,transform] duration-hover ease-out",
              checked ? "scale-100 opacity-100" : "scale-90 opacity-0",
            )}
          >
            <Icon name="check" size={16} />
          </span>
        </span>
      )}
    </label>
  );
}
