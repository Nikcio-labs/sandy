import type { Meta } from "@storybook/react-vite";
import { Steps as StepList } from "./Steps";
import { frame, select, specimen } from "../../test/stories/specimen";

export default {
  title: "Components/Layout",
  tags: ["autodocs"],
  decorators: [frame],
} satisfies Meta;

const labels = ["Providers", "Agent", "Tools", "Review"];

export const Steps = specimen(
  {
    current: 1,
    completed: 1,
    disabled: false,
  },
  [
    "Ordered step list marking the active button with aria-current=step and completed steps with a decorative check icon.",
    "Decorative step numbers are aria-hidden so accessibleLabel overrides never clash with visible text.",
  ],
  ({ current, completed, disabled }, update) => (
    <StepList
      aria-label="Create sandbox steps"
      items={labels.map((label, index) => ({
        label,
        accessibleLabel: `Step ${index + 1}: ${label}`,
        complete: index < completed,
      }))}
      current={current}
      disabled={disabled}
      onSelect={(index) => update({ current: index, completed: Math.max(completed, index) })}
    />
  ),
  {
    current: select(0, 1, 2, 3),
    completed: select(0, 1, 2, 3, 4),
  },
  {
    "First step": { current: 0, completed: 0 },
    "In progress": { current: 2, completed: 2 },
    "All complete": { current: 3, completed: 4 },
    Disabled: { current: 1, completed: 1, disabled: true },
  },
);
