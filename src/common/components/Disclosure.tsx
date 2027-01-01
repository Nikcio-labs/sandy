import type { ComponentProps, ReactNode } from "react";
import { cn } from "../lib/cn";
import Icon from "./Icon";

export type DisclosureProps = Omit<ComponentProps<"details">, "title"> & {
  tone?: "default" | "warning" | "panel";
  summary: ReactNode;
  meta?: ReactNode;
};

export function Disclosure({
  tone = "default",
  summary,
  meta,
  className,
  children,
  ...props
}: DisclosureProps) {
  if (tone === "panel") {
    return (
      <details
        data-slot="disclosure"
        data-tone={tone}
        {...props}
        className={cn(
          "group rounded-lg border border-line bg-surface-soft",
          className,
        )}
      >
        <summary className="flex cursor-pointer list-none items-center gap-2.5 px-4 py-3 text-body-sm font-semibold text-ink group-open:border-b group-open:border-line [&::-webkit-details-marker]:hidden">
          <Icon
            name="chevron-right"
            size={14}
            className="shrink-0 text-muted transition-transform duration-hover ease-out group-open:rotate-90"
          />
          <span>{summary}</span>
          {meta && (
            <span className="ml-auto rounded-pill border border-line bg-surface px-2 py-0.5 text-micro font-semibold text-muted">
              {meta}
            </span>
          )}
        </summary>
        {children}
      </details>
    );
  }
  return (
    <details
      data-slot="disclosure"
      data-tone={tone}
      {...props}
      className={cn(
        tone === "warning" &&
          "warnings mx-4 mt-[14px] rounded-card border border-sand-border bg-sand-soft px-[18px] py-[15px] text-body-sm leading-loose text-sand [overflow-wrap:anywhere] [&_li+li]:mt-2 [&_summary]:font-mid [&_ul]:my-2 [&_ul]:pl-[21px]",
        className,
      )}
    >
      <summary>{summary}</summary>
      {children}
    </details>
  );
}
