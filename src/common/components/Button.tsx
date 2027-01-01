import { Button as UiButton } from "@ui-sdk/react/button";
import { cva } from "class-variance-authority";
import type { ComponentProps, MouseEvent } from "react";
import { cn } from "../lib/cn";
import { Spinner } from "./Progress";

const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 rounded-md font-semibold no-underline transition-[transform,color,border-color,background-color] duration-hover ease-out aria-busy:cursor-wait aria-busy:opacity-85 motion-safe:not-disabled:not-aria-disabled:active:translate-y-[1px] motion-safe:not-disabled:not-aria-disabled:active:scale-[0.985] motion-safe:not-disabled:not-aria-disabled:active:duration-press",
  {
    variants: {
      variant: {
        standard:
          "btn whitespace-nowrap border border-line-strong bg-surface text-ink hover:not-disabled:not-aria-disabled:bg-surface-sunken motion-safe:hover:not-disabled:not-aria-disabled:-translate-y-[1px]",
        primary:
          "btn primary whitespace-nowrap border border-brand bg-brand text-surface hover:not-disabled:not-aria-disabled:border-brand-dark hover:not-disabled:not-aria-disabled:bg-brand-dark focus-visible:outline-offset-[2px] motion-safe:hover:not-disabled:not-aria-disabled:-translate-y-[1px]",
        ink: "btn ink whitespace-nowrap border border-ink bg-ink text-surface hover:not-disabled:not-aria-disabled:border-muted hover:not-disabled:not-aria-disabled:bg-muted focus-visible:outline-offset-[2px] motion-safe:hover:not-disabled:not-aria-disabled:-translate-y-[1px]",
        danger:
          "btn danger whitespace-nowrap border border-red-border bg-red-soft text-red hover:not-disabled:not-aria-disabled:border-red motion-safe:hover:not-disabled:not-aria-disabled:-translate-y-[1px]",
        icon: "iconbtn size-8 shrink-0 border-0 bg-transparent p-1.5 text-muted hover:not-disabled:not-aria-disabled:bg-surface-sunken",
        text: "textbtn border-0 bg-transparent px-0 py-1.5 text-body-sm text-brand-dark focus-visible:outline-offset-[3px] hover:not-disabled:not-aria-disabled:underline",
      },
      size: {
        default: "",
        small: "",
      },
    },
    compoundVariants: [
      {
        variant: ["standard", "primary", "ink", "danger"],
        size: "default",
        className: "min-h-[40px] px-btn-x py-btn-y text-label",
      },
      {
        variant: ["standard", "primary", "ink", "danger"],
        size: "small",
        className: "small min-h-[34px] px-btn-sm-x py-btn-sm-y text-body-sm",
      },
    ],
    defaultVariants: {
      variant: "standard",
      size: "default",
    },
  },
);

export type ButtonProps = Omit<ComponentProps<"button">, "onClick"> & {
  variant?: "standard" | "primary" | "ink" | "danger" | "icon" | "text";
  size?: "default" | "small";
  /** Show progress and prevent activation without moving keyboard focus. */
  busy?: boolean;
  onClick?: (event: MouseEvent<HTMLButtonElement>) => void;
};

export function Button({
  variant = "standard",
  size = "default",
  busy,
  type = "button",
  className,
  children,
  onClick,
  disabled,
  ...props
}: ButtonProps) {
  const blocked = busy || props["aria-disabled"] === true || props["aria-disabled"] === "true";
  return (
    <UiButton
      {...props}
      data-slot="button"
      data-variant={variant}
      data-size={size}
      type={type}
      disabled={disabled}
      focusableWhenDisabled={blocked && !disabled}
      className={cn(buttonVariants({ variant, size }), className)}
      aria-busy={busy || props["aria-busy"]}
      aria-disabled={busy || props["aria-disabled"]}
      onClick={(event) => {
        if (blocked) {
          event.preventDefault();
          event.stopPropagation();
          return;
        }
        onClick?.(event as unknown as MouseEvent<HTMLButtonElement>);
      }}
    >
      {busy && <Spinner />}
      {busy && variant === "icon" ? null : children}
    </UiButton>
  );
}
