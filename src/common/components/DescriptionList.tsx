import type { ComponentProps } from "react";
import { cn } from "../lib/cn";

export function DescriptionList({ className, ...props }: ComponentProps<"dl">) {
  return (
    <dl
      data-slot="description-list"
      {...props}
      className={cn(
        "details m-0 grid grid-cols-[auto_minmax(0,1fr)] items-baseline gap-x-4 gap-y-2.5 text-body-sm [&_code]:text-meta [&_dd]:m-0 [&_dd]:min-w-0 [&_dd]:[overflow-wrap:anywhere] [&_dt]:text-muted",
        className,
      )}
    />
  );
}
