import type { ComponentProps, ReactNode } from "react";
import { cn } from "../lib/cn";
import Icon from "./Icon";

export type LinkRowProps = ComponentProps<"button"> & {
  leading?: ReactNode;
  description?: ReactNode;
  trailing?: ReactNode;
};

export function LinkRow({
  leading,
  children,
  description,
  trailing,
  className,
  ...props
}: LinkRowProps) {
  return (
    <button
      data-slot="link-row"
      type="button"
      {...props}
      className={cn(
        "linkrow flex w-full items-center gap-[14px] border-0 border-b border-line bg-surface p-5 text-left first:rounded-t-lg last:rounded-b-lg last:border-b-0 transition-colors duration-hover ease-hover hover:not-disabled:not-aria-disabled:bg-surface-soft active:transform-none focus-visible:outline-offset-[-3px] max-narrow:p-4 [&>svg:first-child]:size-10 [&>svg:first-child]:rounded-lg [&>svg:first-child]:bg-brand-faint [&>svg:first-child]:p-2.5 [&>svg:first-child]:text-brand-dark [&>svg:last-child]:text-muted [&>svg:last-child]:transition-transform [&>svg:last-child]:duration-hover [&>svg:last-child]:ease-out motion-safe:hover:not-disabled:not-aria-disabled:[&>svg:last-child]:translate-x-[3px]",
        className,
      )}
    >
      {leading}
      <span className="min-w-0 flex-1">
        <strong
          className={cn(
            "block font-display text-[18px] font-medium [overflow-wrap:anywhere]",
            description && "mb-1",
          )}
        >
          {children}
        </strong>
        {description && (
          <small className="block text-label leading-snug text-muted [overflow-wrap:anywhere]">
            {description}
          </small>
        )}
      </span>
      {trailing}
      <Icon name="chevron-right" size={16} />
    </button>
  );
}
