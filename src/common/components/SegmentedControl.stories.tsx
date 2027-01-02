import type { Meta } from "@storybook/react-vite";
import { SegmentedControl as Control } from "./SegmentedControl";
import { frame, select, specimen } from "../../test/stories/specimen";

export default {
  title: "Components/Selection",
  tags: ["autodocs"],
  decorators: [frame],
} satisfies Meta;

const items = [
  { value: "all", label: "All", count: 6 },
  { value: "running", label: "Running", count: 3 },
  { value: "stopped", label: "Stopped", count: 3 },
] as const;

export const SegmentedControl = specimen(
  {
    label: "Filter by state",
    variant: "standard" as "standard" | "filter",
    value: "all" as "all" | "running" | "stopped",
    showCounts: false,
    disabled: false,
  },
  [
    "Grouped toggle buttons exposing aria-pressed for the active choice. Use standard for mode switches and filter for compact toolbar filters.",
  ],
  ({ label, variant, value, showCounts, disabled }, update) => (
    <Control
      label={label}
      variant={variant}
      value={value}
      options={items.map((item) => ({
        value: item.value,
        disabled,
        label: showCounts ? (
          <>
            {item.label} <span>{item.count}</span>
          </>
        ) : (
          item.label
        ),
      }))}
      onChange={(next) => update({ value: next })}
    />
  ),
  {
    variant: select("standard", "filter"),
    value: select("all", "running", "stopped"),
  },
  {
    Standard: { variant: "standard", value: "running" },
    Filter: { variant: "filter", value: "all" },
    "With counts": { variant: "filter", showCounts: true, value: "running" },
    Disabled: { disabled: true },
  },
);
