import { cva } from "class-variance-authority";
import type { ComponentProps } from "react";
import { cn } from "../lib/cn";

export function EmptyState({ className, ...props }: ComponentProps<"div">) {
  return (
    <div
      data-slot="empty-state"
      {...props}
      className={cn(
        "empty px-[22px] py-10 text-center [&_.actions]:justify-center [&_.avatar]:mx-auto [&_.avatar]:mb-4 [&_.avatar]:size-[46px] [&_h3]:mb-2 [&_h3]:text-[21px] [&_p]:mx-auto [&_p]:mb-[18px] [&_p]:max-w-[39ch] [&_p]:text-body-sm [&_p]:text-muted [&_p:last-child]:mb-0",
        className,
      )}
    />
  );
}

const emptyIconVariants = cva(
  "empty-icon mb-4 inline-grid size-16 place-items-center rounded-tile border [&_>svg]:animate-confirm",
  {
    variants: {
      tone: {
        brand: "border-brand-border bg-brand-soft text-brand-dark",
        green: "green border-green-soft bg-green-soft text-green",
        red: "red border-red-border bg-red-soft text-red",
      },
    },
    defaultVariants: {
      tone: "brand",
    },
  },
);

export type EmptyIconProps = ComponentProps<"span"> & {
  tone?: "brand" | "green" | "red";
};

export function EmptyIcon({ tone = "brand", className, ...props }: EmptyIconProps) {
  return (
    <span
      data-slot="empty-icon"
      aria-hidden="true"
      {...props}
      className={cn(emptyIconVariants({ tone }), className)}
    />
  );
}
