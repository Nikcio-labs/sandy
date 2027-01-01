import type { ReactNode } from "react";
import { cn } from "../lib/cn";
import Icon from "./Icon";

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
          ? "tool-option relative flex cursor-pointer items-start gap-2.5 rounded-lg border border-line-strong bg-surface px-[13px] py-3 text-left shadow-panel transition-[transform,background-color,border-color] duration-hover ease-out focus-within:outline-[2px] focus-within:outline-brand focus-within:outline-offset-[-2px]"
          : "option relative flex cursor-pointer items-start gap-2 rounded-lg border border-line-strong bg-surface p-[13px] text-left shadow-panel transition-[transform,background-color,border-color] duration-hover ease-out focus-within:outline-[2px] focus-within:outline-brand focus-within:outline-offset-[-2px]",
        checked
          ? "selected border-brand bg-brand-faint shadow-[inset_0_0_0_1px_var(--brand)]"
          : "hover:not-has-[input:disabled]:border-brand-border",
        disabled && "disabled cursor-not-allowed opacity-60",
        !disabled &&
          (isTool
            ? "motion-safe:hover:-translate-y-[1px]"
            : "motion-safe:hover:-translate-y-[2px]"),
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
            "tool-check mt-0.5 grid size-[22px] shrink-0 place-items-center rounded-sm border transition-[background-color,border-color,color] duration-hover ease-out",
            checked
              ? "border-brand bg-brand text-surface"
              : "border-line-strong bg-surface-soft text-muted",
          )}
          aria-hidden="true"
        >
          <Icon name={checked ? "check" : "plus"} size={13} />
        </span>
      )}
      {children ??
        (isTool ? (
          <span className="tool-option-body flex min-w-0 flex-1 flex-col gap-1">
            <span className="tool-option-head flex flex-wrap items-center gap-1.5">
              <strong className="font-display text-label font-semibold [overflow-wrap:anywhere]">
                {title}
              </strong>
            </span>
            {description && (
              <span className="help tool-option-desc m-0 line-clamp-2 text-meta leading-[1.45] text-muted">
                {description}
              </span>
            )}
          </span>
        ) : (
          <span className="option-body flex min-w-0 flex-1 flex-col gap-2">
            <span className="option-title flex flex-wrap items-center gap-2 text-body-sm font-semibold leading-normal [overflow-wrap:anywhere]">
              {title}
            </span>
            {description && (
              <span className="help intro m-0 text-body-sm font-normal leading-normal text-muted">
                {description}
              </span>
            )}
          </span>
        ))}
      {trailing}
      {!isTool && (
        <span
          aria-hidden="true"
          className={cn(
            "ml-auto flex size-4 shrink-0 self-end items-center justify-center text-brand-dark transition-[opacity,transform] duration-hover ease-out",
            checked ? "scale-100 opacity-100" : "scale-75 opacity-0",
          )}
        >
          <Icon name="check" size={16} />
        </span>
      )}
    </label>
  );
}
