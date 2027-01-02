import type { Meta } from "@storybook/react-vite";
import { fn } from "storybook/test";
import { Badge as Tag, type BadgeVariant } from "./Badge";
import { frame, select, specimen } from "../../test/stories/specimen";

export default {
  title: "Components/Identity",
  tags: ["autodocs"],
  decorators: [frame],
} satisfies Meta;

export const Badge = specimen(
  {
    label: "Recommended",
    variant: "green" as BadgeVariant,
    interactive: false,
    onClick: fn(),
  },
  [
    "Badges label metadata rather than actions. Use neutral for counts, accent for type, green for success, danger for required or invalid values and pill for versions.",
    "Interactive badges render as buttons for clickable section jumps such as template YAML chips.",
  ],
  ({ label, variant, interactive, onClick }) =>
    interactive ? (
      <Tag as="button" variant={variant} onClick={onClick}>
        {label}
      </Tag>
    ) : (
      <Tag variant={variant}>{label}</Tag>
    ),
  { variant: select("neutral", "accent", "green", "danger", "pill") },
  {
    Neutral: { variant: "neutral", label: "3 tools" },
    Accent: { variant: "accent", label: "Agent" },
    Green: { variant: "green", label: "Recommended" },
    Danger: { variant: "danger", label: "Required" },
    Pill: { variant: "pill", label: "v1.4.2" },
    Interactive: { variant: "pill", label: "Workspaces", interactive: true },
  },
);
