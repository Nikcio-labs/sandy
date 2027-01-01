import { cva } from "class-variance-authority";
import type { ComponentProps } from "react";
import { cn } from "../lib/cn";

export type BadgeVariant = "neutral" | "accent" | "green" | "danger" | "pill";

const badgeVariants = cva(
  "badge inline-flex items-center gap-1.5 whitespace-nowrap font-semibold leading-normal tabular-nums",
  {
    variants: {
      variant: {
        neutral: "rounded-sm bg-surface-sunken px-2 py-0.5 text-meta text-muted",
        accent: "accent rounded-sm bg-brand-soft px-2 py-0.5 text-meta text-brand-dark",
        green: "green rounded-sm bg-green-soft px-2 py-0.5 text-meta text-green",
        danger: "danger rounded-sm bg-red-soft px-2 py-0.5 text-meta text-red",
        pill: "pill rounded-[20px] border border-line-strong bg-surface px-[9px] py-1 text-body-sm font-medium text-muted",
      },
    },
    defaultVariants: {
      variant: "neutral",
    },
  },
);

type BadgeProps = { variant?: BadgeVariant } & (
  | ({ as?: "span" } & ComponentProps<"span">)
  | ({ as: "button" } & ComponentProps<"button">)
);

export function Badge({ variant = "neutral", className, ...props }: BadgeProps) {
  const classes = cn(badgeVariants({ variant }), className);
  if (props.as === "button") {
    const { as: Tag, ...button } = props;
    return <Tag data-slot="badge" data-variant={variant} type="button" {...button} className={classes} />;
  }
  const { as: Tag = "span", ...span } = props;
  return <Tag data-slot="badge" data-variant={variant} {...span} className={classes} />;
}
