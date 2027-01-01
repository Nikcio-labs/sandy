import type { Meta } from "@storybook/react-vite";
import { frame, select, specimen } from "../test/stories/specimen";

export default {
  title: "Components/Identity",
  tags: ["autodocs"],
  decorators: [frame],
} satisfies Meta;

export const Badge = specimen(
  { label: "Recommended", variant: "green" },
  [
    "Badges label metadata rather than actions. Use neutral for counts, accent for type, green for success, danger for required or invalid values and pill for versions.",
  ],
  ({ label, variant }) => (
    <span className={variant === "neutral" ? "badge" : `badge ${variant}`}>{label}</span>
  ),
  { variant: select("neutral", "accent", "green", "danger", "pill") },
);
