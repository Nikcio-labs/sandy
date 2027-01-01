import type { ReactNode } from "react";
import { cn } from "../lib/cn";

/** The page title block: heading, optional subtitle, and an optional action on the right. */
export function PageHead({
  title,
  subtitle,
  action,
  className,
}: {
  title: string;
  subtitle?: ReactNode;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <header
      data-slot="page-head"
      className={cn(
        "pagehead mb-8 flex items-center justify-between gap-5 max-narrow:mb-[18px] max-narrow:flex-wrap max-narrow:gap-2 [&_.btn]:min-h-[44px]",
        className,
      )}
    >
      <div className="min-w-0">
        <h1 className="text-title font-strong tracking-title max-narrow:text-title-compact motion-safe:starting:translate-y-[5px] motion-safe:transition-transform motion-safe:duration-panel motion-safe:ease-enter">
          {title}
        </h1>
        {subtitle && (
          <p className="mb-0 mt-1.5 text-label text-muted" role="status">
            {subtitle}
          </p>
        )}
      </div>
      {action}
    </header>
  );
}
