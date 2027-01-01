import type { ComponentProps } from "react";
import { Spinner } from "./Progress";

export type ButtonProps = ComponentProps<"button"> & {
  variant?: "standard" | "primary" | "ink" | "danger" | "icon" | "text";
  size?: "default" | "small";
  /** Show progress and prevent activation without moving keyboard focus. */
  busy?: boolean;
};

export function Button({
  variant = "standard",
  size = "default",
  busy,
  type = "button",
  className,
  children,
  onClick,
  ...props
}: ButtonProps) {
  const boxed = variant !== "icon" && variant !== "text";
  const classes = [
    boxed ? "btn" : `${variant}btn`,
    boxed && variant !== "standard" && variant,
    boxed && size === "small" && "small",
    className,
  ];
  const blocked = busy || props["aria-disabled"] === true || props["aria-disabled"] === "true";
  return (
    <button
      {...props}
      type={type}
      className={classes.filter(Boolean).join(" ")}
      aria-busy={busy || props["aria-busy"]}
      aria-disabled={busy || props["aria-disabled"]}
      onClick={blocked ? (event) => {
        event.preventDefault();
        event.stopPropagation();
      } : onClick}
    >
      {busy && <Spinner />}
      {busy && variant === "icon" ? null : children}
    </button>
  );
}
