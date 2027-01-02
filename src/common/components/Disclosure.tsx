import type { ComponentProps, ReactNode, Ref } from "react";
import { cn } from "../lib/cn";
import Icon from "./Icon";

export type DisclosureProps = Omit<ComponentProps<"details">, "title"> & {
  tone?: "default" | "warning" | "panel";
  summary: ReactNode;
  summaryRef?: Ref<HTMLElement>;
  meta?: ReactNode;
};

export function Disclosure({
  tone = "default",
  summary,
  summaryRef,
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
        <summary
          ref={summaryRef}
          className="flex cursor-pointer list-none items-center gap-2.5 rounded-lg px-4 py-3 text-body-sm font-semibold text-ink focus-visible:focus-ring group-open:rounded-b-none group-open:border-b group-open:border-line [&::-webkit-details-marker]:hidden"
        >
          <Icon
            name="chevron-right"
            size={14}
            className="shrink-0 text-muted transition-transform duration-hover ease-in-out group-open:rotate-90"
          />
          <span className="min-w-0">{summary}</span>
          {meta && (
            <span className="ml-auto shrink-0 whitespace-nowrap rounded-pill border border-line bg-surface px-2 py-0.5 text-micro font-semibold text-muted">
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
        tone === "warning"
          ? "group warnings rounded-card border border-sand-border bg-sand-soft px-4 py-3.5 text-body-sm leading-loose text-sand [overflow-wrap:anywhere] group-open:[&_summary]:mb-1.5 [&_li+li]:mt-2 [&_p:last-child]:mb-0 [&_summary]:font-mid [&_summary::marker]:text-sand [&_ul]:my-2 [&_ul]:pl-5"
          : "text-body-sm [&_p:last-child]:mb-0",
        className,
      )}
    >
      <summary ref={summaryRef}>{summary}</summary>
      {children}
    </details>
  );
}
