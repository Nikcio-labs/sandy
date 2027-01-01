import type { Meta } from "@storybook/react-vite";
import { fn } from "storybook/test";
import { Button as ActionButton, type ButtonProps } from "./Button";
import Icon, { iconNames, type IconName } from "./Icon";
import { frame, select, specimen } from "../../test/stories/specimen";

export default {
  title: "Components/Actions",
  tags: ["autodocs"],
  decorators: [frame],
} satisfies Meta;

const buttonStates = select("enabled", "disabled", "busy");
const variants = select("primary", "standard", "ink", "danger", "icon", "text");
const sizes = select("default", "small");

export const Button = specimen(
  {
    label: "Create sandbox",
    variant: "primary" as NonNullable<ButtonProps["variant"]>,
    size: "default" as NonNullable<ButtonProps["size"]>,
    state: "enabled",
    icon: "create" as IconName | "none",
    onClick: fn(),
  },
  [
    "Use one primary action per surface. Standard is neutral, ink emphasizes secondary actions, and danger marks destructive actions.",
    "Small buttons fit dense lists. Icon-only buttons require an accessible label describing the action, and borderless text buttons handle lower-emphasis commands.",
    "Busy actions keep focus but block repeated activation; disabled actions leave the tab order.",
  ],
  ({ label, variant, size, state, icon, onClick }) => {
    const iconOnly = variant === "icon";
    const resolvedIcon: IconName | null = iconOnly
      ? icon === "none"
        ? "refresh"
        : icon
      : icon === "none"
        ? null
        : icon;
    return (
      <ActionButton
        variant={variant}
        size={size}
        disabled={state === "disabled"}
        busy={state === "busy"}
        aria-label={iconOnly ? label : undefined}
        onClick={state === "enabled" ? onClick : undefined}
      >
        {state !== "busy" && resolvedIcon && <Icon name={resolvedIcon} size={iconOnly ? 16 : 16} />}
        {!iconOnly && label}
      </ActionButton>
    );
  },
  {
    variant: variants,
    size: { ...sizes, if: { arg: "variant", neq: "icon" } },
    state: buttonStates,
    icon: select("none", ...iconNames),
  },
  {
    Primary: { variant: "primary", icon: "create", label: "Create sandbox" },
    Standard: { variant: "standard", icon: "none", label: "Cancel" },
    Ink: { variant: "ink", icon: "terminal", label: "Open sandbox" },
    Danger: { variant: "danger", icon: "trash", label: "Remove" },
    Small: { variant: "standard", size: "small", icon: "none", label: "Start" },
    Icon: { variant: "icon", icon: "refresh", label: "Refresh" },
    Text: { variant: "text", icon: "none", label: "Try again" },
    Disabled: { state: "disabled" },
    Busy: { state: "busy", label: "Creating…" },
  },
);
