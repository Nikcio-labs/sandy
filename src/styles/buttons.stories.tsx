import type { Meta } from "@storybook/react-vite";
import { fn } from "storybook/test";
import Icon, { iconNames, type IconName } from "../common/components/Icon";
import { frame, select, specimen } from "../test/stories/specimen";

export default {
  title: "Components/Actions",
  tags: ["autodocs"],
  decorators: [frame],
} satisfies Meta;

const buttonStates = select("enabled", "disabled", "busy");
export const Button = specimen(
  {
    label: "Create sandbox",
    variant: "primary",
    small: false,
    state: "enabled",
    icon: "create" as IconName | "none",
    onClick: fn(),
  },
  [
    "Use one primary action per surface. Standard is neutral, ink emphasizes secondary actions, and danger marks destructive actions.",
    "Small buttons fit dense lists. Busy actions keep focus but block repeated activation; disabled actions leave the tab order.",
  ],
  ({ label, variant, small, state, icon, onClick }) => (
    <button
      type="button"
      className={`btn ${variant === "standard" ? "" : variant} ${small ? "small" : ""}`}
      disabled={state === "disabled"}
      aria-disabled={state === "busy" || undefined}
      aria-busy={state === "busy" || undefined}
      onClick={state === "enabled" ? onClick : undefined}
    >
      {state === "busy" ? (
        <span className="spinner" aria-hidden="true" />
      ) : (
        icon !== "none" && <Icon name={icon} />
      )}
      {label}
    </button>
  ),
  {
    variant: select("primary", "standard", "ink", "danger"),
    state: buttonStates,
    icon: select("none", ...iconNames),
  },
  {
    Secondary: { variant: "standard", icon: "none", label: "Cancel" },
    Ink: { variant: "ink", icon: "terminal", label: "Open sandbox" },
    Danger: { variant: "danger", icon: "trash", label: "Remove" },
    Small: { small: true, icon: "none", label: "Start" },
    Disabled: { state: "disabled" },
    Busy: { state: "busy", label: "Creating…" },
  },
);

export const IconButton = specimen(
  { label: "Refresh", icon: "refresh" as IconName, disabled: false, onClick: fn() },
  [
    "Icon-only actions need an accessible name that describes the action. The icon itself is decorative.",
  ],
  ({ label, icon, ...args }) => (
    <button type="button" className="iconbtn" aria-label={label} {...args}>
      <Icon name={icon} />
    </button>
  ),
  { icon: select(...iconNames) },
);

export const TextButton = specimen(
  { label: "Try again", disabled: false, onClick: fn() },
  [
    "Borderless text actions are for lower-emphasis commands such as retry or back. They retain button keyboard behavior.",
  ],
  ({ label, ...args }) => (
    <button type="button" className="textbtn" {...args}>
      {label}
    </button>
  ),
);
