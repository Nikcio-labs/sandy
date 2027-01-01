import type { ComponentProps } from "react";

export type BannerVariant = "notice" | "error" | "inline-error" | "note";

type BannerProps = { variant?: BannerVariant } & (
  | ({ as?: "div" } & ComponentProps<"div">)
  | ({ as: "p" } & ComponentProps<"p">)
);

const variantClass: Record<BannerVariant, string> = {
  notice: "banner",
  error: "banner error",
  "inline-error": "inline-error",
  note: "note",
};

export function Banner({ variant = "notice", className, role, ...props }: BannerProps) {
  const classes = [variantClass[variant], className].filter(Boolean).join(" ");
  const resolvedRole =
    role ?? (variant === "error" || variant === "inline-error" ? "alert" : undefined);
  if (props.as === "p") {
    const { as: Tag, ...paragraph } = props;
    return <Tag role={resolvedRole} {...paragraph} className={classes} />;
  }
  const { as: Tag = "div", ...div } = props;
  return <Tag role={resolvedRole} {...div} className={classes} />;
}
