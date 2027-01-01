import type { ComponentProps } from "react";

export type BadgeVariant = "neutral" | "accent" | "green" | "danger" | "pill";
type BadgeProps = { variant?: BadgeVariant } & (
  | ({ as?: "span" } & ComponentProps<"span">)
  | ({ as: "button" } & ComponentProps<"button">)
);

export function Badge({ variant = "neutral", className, ...props }: BadgeProps) {
  const classes = ["badge", variant !== "neutral" && variant, className].filter(Boolean).join(" ");
  if (props.as === "button") {
    const { as: Tag, ...button } = props;
    return <Tag type="button" {...button} className={classes} />;
  }
  const { as: Tag = "span", ...span } = props;
  return <Tag {...span} className={classes} />;
}
