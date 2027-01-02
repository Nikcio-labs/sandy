import { Button as UiButton } from "@ui-sdk/react/button";
import { cva } from "class-variance-authority";
import {
  useRef,
  useState,
  type ComponentProps,
  type MouseEvent,
  type ReactNode,
  type Ref,
} from "react";
import { createPortal } from "react-dom";
import { cn } from "../lib/cn";
import Icon from "./Icon";
import { Spinner } from "./Progress";
import {
  anchoredMenuMotionClasses,
  handleMenuKeyDown,
  menuItemClasses,
  menuListClasses,
  useAnchoredMenu,
  useMenuDismiss,
} from "./useAnchoredMenu";

const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 rounded-md font-semibold no-underline transition-[scale,transform,color,border-color,background-color] duration-hover ease-hover aria-busy:cursor-wait aria-busy:opacity-85",
  {
    variants: {
      variant: {
        standard:
          "btn whitespace-nowrap border border-line-strong bg-surface text-ink hover:not-disabled:not-aria-disabled:bg-surface-sunken",
        primary:
          "btn primary whitespace-nowrap border border-brand bg-brand text-surface hover:not-disabled:not-aria-disabled:border-brand-dark hover:not-disabled:not-aria-disabled:bg-brand-dark focus-visible:outline-offset-[2px]",
        ink: "btn ink whitespace-nowrap border border-ink bg-ink text-surface hover:not-disabled:not-aria-disabled:border-muted hover:not-disabled:not-aria-disabled:bg-muted focus-visible:outline-offset-[2px]",
        danger:
          "btn danger whitespace-nowrap border border-red-border bg-red-soft text-red hover:not-disabled:not-aria-disabled:border-red",
        icon: "iconbtn size-8 shrink-0 border-0 bg-transparent p-1.5 text-muted hover:not-disabled:not-aria-disabled:bg-surface-sunken motion-safe:not-disabled:not-aria-disabled:active:scale-[0.97] motion-safe:not-disabled:not-aria-disabled:active:duration-press motion-safe:not-disabled:not-aria-disabled:active:ease-out",
        text: "textbtn border-0 bg-transparent px-0 py-1.5 text-body-sm text-brand-dark focus-visible:outline-offset-[3px] hover:not-disabled:not-aria-disabled:underline motion-safe:not-disabled:not-aria-disabled:active:scale-[0.97] motion-safe:not-disabled:not-aria-disabled:active:duration-press motion-safe:not-disabled:not-aria-disabled:active:ease-out",
      },
      size: {
        default: "",
        small: "",
      },
      grouped: {
        true: "",
        false: "",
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
      {
        variant: ["standard", "primary", "ink", "danger"],
        grouped: false,
        className:
          "motion-safe:not-disabled:not-aria-disabled:active:scale-[0.97] motion-safe:not-disabled:not-aria-disabled:active:duration-press motion-safe:not-disabled:not-aria-disabled:active:ease-out",
      },
    ],
    defaultVariants: {
      variant: "standard",
      size: "default",
      grouped: false,
    },
  },
);

export type ButtonProps = Omit<ComponentProps<"button">, "onClick"> & {
  variant?: "standard" | "primary" | "ink" | "danger" | "icon" | "text";
  size?: "default" | "small";
  /** Suppress individual hover/press transforms when a parent wrapper animates a split button as one unit. */
  grouped?: boolean;
  /** Show progress and prevent activation without moving keyboard focus. */
  busy?: boolean;
  onClick?: (event: MouseEvent<HTMLButtonElement>) => void;
};

export function Button({
  variant = "standard",
  size = "default",
  grouped = false,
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
      data-slot="button"
      data-variant={variant}
      data-size={size}
      {...props}
      type={type}
      disabled={disabled}
      focusableWhenDisabled={blocked && !disabled}
      className={cn(buttonVariants({ variant, size, grouped }), className)}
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

export type SplitButtonOption = {
  id: string;
  label: ReactNode;
  icon?: ReactNode;
  selected?: boolean;
  disabled?: boolean;
};

export type SplitButtonProps = {
  variant?: "standard" | "primary" | "ink" | "danger";
  size?: "default" | "small";
  children: ReactNode;
  ref?: Ref<HTMLButtonElement>;
  title?: string;
  "aria-label"?: string;
  menuLabel: string;
  menuTitle?: string;
  options: SplitButtonOption[];
  menuMinWidth?: number;
  disabled?: boolean;
  ariaDisabled?: boolean;
  busy?: boolean;
  open?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  /** Renders the option menu in document flow below the button for Storybook examples. */
  inline?: boolean;
  className?: string;
  primaryClassName?: string;
  menuClassName?: string;
  onClick?: (event: MouseEvent<HTMLButtonElement>) => void;
  onSelect: (id: string) => void;
};

/** A primary action button joined with a chevron menu trigger so hover and press move both halves as one control. */
export function SplitButton({
  variant = "standard",
  size = "default",
  children,
  ref,
  title,
  "aria-label": ariaLabel,
  menuLabel,
  menuTitle = "Options",
  options,
  menuMinWidth = 202,
  disabled,
  ariaDisabled,
  busy,
  open: controlledOpen,
  defaultOpen = false,
  onOpenChange,
  inline = false,
  className,
  primaryClassName,
  menuClassName,
  onClick,
  onSelect,
}: SplitButtonProps) {
  const [internalOpen, setInternalOpen] = useState(defaultOpen);
  const anchor = useRef<HTMLSpanElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const blocked = Boolean(disabled || ariaDisabled || busy);
  const hasMenu = options.length > 0;
  const isOpen = hasMenu && (controlledOpen ?? internalOpen);
  const setOpen = (next: boolean) => {
    if (controlledOpen === undefined) setInternalOpen(next);
    onOpenChange?.(next);
  };
  const close = () => {
    setOpen(false);
    if (!inline) trigger.current?.focus({ preventScroll: true });
  };
  const { placement, portalTarget } = useAnchoredMenu(isOpen && !inline, anchor, {
    minWidth: menuMinWidth,
    onAnchorHidden: () => setOpen(false),
  });
  useMenuDismiss(isOpen && !inline, placement, menu, trigger, () => setOpen(false));

  const menuContent = (
    <div
      className={cn(
        menuListClasses,
        inline
          ? "open-menu static mt-1 block max-h-[240px]"
          : cn("select-list-fixed open-menu fixed block max-h-[240px]", placement && anchoredMenuMotionClasses(placement.side)),
        menuClassName,
      )}
      ref={menu}
      style={
        inline
          ? { minWidth: menuMinWidth }
          : placement
            ? {
                left: placement.left,
                top: placement.top,
                bottom: placement.bottom,
                width: placement.width,
                maxHeight: placement.maxHeight,
              }
            : undefined
      }
      role="group"
      aria-label={menuTitle}
      onKeyDown={(event) => handleMenuKeyDown(event, close)}
    >
      {options.map((option) => (
        <button
          key={option.id}
          type="button"
          className={cn(
            "select-option flex w-full items-center gap-1.5 border-0 bg-transparent hover:bg-brand-soft focus-visible:bg-brand-soft aria-pressed:font-bold disabled:cursor-not-allowed disabled:text-faint",
            menuItemClasses,
          )}
          disabled={option.disabled}
          aria-pressed={option.selected}
          onClick={() => {
            close();
            if (!disabled && !ariaDisabled && !option.disabled) onSelect(option.id);
          }}
        >
          {option.icon}
          {option.label}
          {option.selected && <Icon name="check" size={14} className="open-check ml-auto" />}
        </button>
      ))}
    </div>
  );

  const split = (
    <span
      ref={anchor}
      data-slot="split-button"
      className={cn(
        "open-split inline-flex transition-transform duration-press ease-out",
        !blocked && "motion-safe:active:scale-[0.97]",
        className,
      )}
    >
      <Button
        ref={ref}
        grouped
        variant={variant}
        size={size}
        busy={busy}
        disabled={disabled}
        aria-disabled={ariaDisabled || undefined}
        title={title}
        aria-label={ariaLabel}
        className={cn(
          "flex-1",
          hasMenu && "whitespace-normal rounded-r-none px-2 focus-visible:relative focus-visible:z-10",
          hasMenu && (variant === "ink" || variant === "primary") && "border-r-0",
          primaryClassName,
        )}
        onClick={onClick}
      >
        {children}
      </Button>
      {hasMenu && (
        <Button
          ref={trigger}
          grouped
          variant={variant}
          size={size}
          disabled={disabled}
          aria-disabled={ariaDisabled || undefined}
          aria-label={menuLabel}
          aria-expanded={isOpen}
          className={cn(
            "open-options w-8 min-w-8 shrink-0 rounded-l-none px-2 focus-visible:relative focus-visible:z-10 [&_svg]:block [&_svg]:transition-transform [&_svg]:duration-hover [&_svg]:ease-in-out",
            isOpen ? "[&_svg]:-rotate-90" : "[&_svg]:rotate-90",
            variant === "ink"
              ? "border-l border-l-muted"
              : variant === "primary"
                ? "border-l border-l-brand-dark"
                : "border-l-0",
          )}
          onClick={() => setOpen(!isOpen)}
          onKeyDown={(event) => {
            if (!blocked && event.key === "ArrowDown") {
              event.preventDefault();
              setOpen(true);
            }
          }}
        >
          <Icon name="chevron-right" size={15} />
        </Button>
      )}
      {!inline && isOpen && portalTarget && placement && createPortal(menuContent, portalTarget)}
    </span>
  );

  if (inline) {
    return (
      <div className="inline-flex flex-col items-stretch">
        {split}
        {isOpen && menuContent}
      </div>
    );
  }
  return split;
}
