import type { ComponentProps } from "react";
import { cn } from "../lib/cn";

export function DescriptionList({ className, ...props }: ComponentProps<"dl">) {
  return (
    <dl
      data-slot="description-list"
      {...props}
      className={cn(
        "details mt-[18px] grid grid-cols-[75px_minmax(0,1fr)] gap-2.5 text-body-sm [&_code]:text-[13.5px] [&_dd]:m-0 [&_dd]:[overflow-wrap:anywhere] [&_dt]:text-muted",
        className,
      )}
    />
  );
}
