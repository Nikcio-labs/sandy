import { cva } from "class-variance-authority";
import type { ComponentProps } from "react";
import { cn } from "../lib/cn";

export type BannerVariant = "notice" | "error" | "inline-error" | "note";

const bannerVariants = cva(
  "max-w-none [overflow-wrap:anywhere] [&_p]:mb-2 [&_p]:mt-1 [&_p]:text-body-sm [&_p:last-child]:mb-0 [&_strong]:font-semibold",
  {
    variants: {
      variant: {
        notice:
          "banner mb-4 rounded-lg border border-sand-border bg-sand-soft px-3.5 py-3 text-body-sm [&_strong]:text-ink",
        error:
          "banner error mb-4 rounded-lg border border-red-border bg-red-soft px-3.5 py-3 text-body-sm text-red [&_strong]:text-ink",
        "inline-error":
          "inline-error mb-3 rounded-lg border border-red-border bg-red-soft px-3.5 py-3 text-body-sm leading-normal text-red",
        note: "note mb-4 rounded-card border border-dashed border-line-strong bg-surface-soft p-6 text-body-sm leading-loose text-muted [&_h3]:mb-2",
      },
    },
    defaultVariants: {
      variant: "notice",
    },
  },
);

type BannerProps = { variant?: BannerVariant } & (
  | ({ as?: "div" } & ComponentProps<"div">)
  | ({ as: "p" } & ComponentProps<"p">)
);

export function Banner({ variant = "notice", className, role, ...props }: BannerProps) {
  const classes = cn(bannerVariants({ variant }), className);
  const resolvedRole =
    role ?? (variant === "error" || variant === "inline-error" ? "alert" : undefined);
  if (props.as === "p") {
    const { as: Tag, ...paragraph } = props;
    return <Tag data-slot="banner" data-variant={variant} role={resolvedRole} {...paragraph} className={classes} />;
  }
  const { as: Tag = "div", ...div } = props;
  return <Tag data-slot="banner" data-variant={variant} role={resolvedRole} {...div} className={classes} />;
}
