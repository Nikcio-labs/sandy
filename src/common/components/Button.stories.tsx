import { useState } from "react";
import type { Meta } from "@storybook/react-vite";
import { fn } from "storybook/test";
import { Button as ActionButton, SplitButton, type ButtonProps } from "./Button";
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

const splitOptions = [
  { id: "desktop", label: "Sandy Desktop", icon: <Icon name="terminal" size={15} /> },
  { id: "vscode", label: "VS Code", icon: <Icon name="code" size={15} /> },
  { id: "terminal", label: "Terminal", icon: <Icon name="terminal" size={15} /> },
  { id: "opencode", label: "OpenCode Desktop", icon: <Icon name="globe" size={15} /> },
];

function SplitDemo({
  label,
  variant,
  size,
  state,
  icon,
  inline,
  defaultOpen,
  onClick,
}: {
  label: string;
  variant: "standard" | "primary" | "ink" | "danger";
  size: "default" | "small";
  state: string;
  icon: IconName | "none";
  inline: boolean;
  defaultOpen: boolean;
  onClick: () => void;
}) {
  const [selected, setSelected] = useState("terminal");
  const resolvedIcon = icon === "none" ? null : icon;
  return (
    <SplitButton
      variant={variant}
      size={size}
      disabled={state === "disabled"}
      busy={state === "busy"}
      inline={inline}
      defaultOpen={defaultOpen}
      menuLabel="Open options"
      menuTitle="Open with"
      options={splitOptions.map((option) => ({
        ...option,
        selected: option.id === selected,
      }))}
      onClick={state === "enabled" ? onClick : undefined}
      onSelect={(id) => {
        setSelected(id);
        onClick();
      }}
    >
      {state !== "busy" && resolvedIcon && <Icon name={resolvedIcon} size={16} />}
      {label}
    </SplitButton>
  );
}

export const Button = specimen(
  {
    label: "Create sandbox",
    variant: "primary" as NonNullable<ButtonProps["variant"]>,
    size: "default" as NonNullable<ButtonProps["size"]>,
    state: "enabled",
    icon: "create" as IconName | "none",
    split: false,
    inline: false,
    open: false,
    onClick: fn(),
  },
  [
    "Use one primary action per surface. Standard is neutral, ink emphasizes secondary actions, and danger marks destructive actions.",
    "Small buttons fit dense lists. Icon-only buttons require an accessible label describing the action, and borderless text buttons handle lower-emphasis commands.",
    "Split buttons join a primary command with a chevron menu trigger inside one wrapper so hover lift and press motion move both halves as a single control.",
    "Busy actions keep focus but block repeated activation; disabled actions leave the tab order.",
  ],
  ({ label, variant, size, state, icon, split, inline, open, onClick }) => {
    const canSplit = split && variant !== "icon" && variant !== "text";
    if (canSplit) {
      return (
        <SplitDemo
          label={label}
          variant={variant}
          size={size}
          state={state}
          icon={icon}
          inline={inline}
          defaultOpen={open}
          onClick={onClick}
        />
      );
    }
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
        {state !== "busy" && resolvedIcon && <Icon name={resolvedIcon} size={16} />}
        {!iconOnly && label}
      </ActionButton>
    );
  },
  {
    variant: variants,
    size: { ...sizes, if: { arg: "variant", neq: "icon" } },
    state: buttonStates,
    icon: select("none", ...iconNames),
    split: { control: "boolean", if: { arg: "variant", neq: "icon" } },
    inline: { table: { disable: true } },
    open: { table: { disable: true } },
  },
  {
    Primary: { variant: "primary", icon: "create", label: "Create sandbox" },
    Standard: { variant: "standard", icon: "none", label: "Cancel" },
    Ink: { variant: "ink", icon: "terminal", label: "Open sandbox" },
    Danger: { variant: "danger", icon: "trash", label: "Remove" },
    Small: { variant: "standard", size: "small", icon: "none", label: "Start" },
    Icon: { variant: "icon", icon: "refresh", label: "Refresh" },
    Text: { variant: "text", icon: "none", label: "Try again" },
    "Split (closed)": { split: true, variant: "ink", icon: "terminal", label: "Terminal" },
    "Split (open)": {
      split: true,
      inline: true,
      open: true,
      variant: "ink",
      icon: "terminal",
      label: "Terminal",
    },
    "Split (small)": {
      split: true,
      variant: "standard",
      size: "small",
      icon: "terminal",
      label: "Open",
    },
    Disabled: { state: "disabled" },
    Busy: { state: "busy", label: "Creating…" },
  },
);
