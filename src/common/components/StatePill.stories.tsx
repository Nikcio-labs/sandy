import type { Meta } from "@storybook/react-vite";
import { StatePill as Pill } from "./StatePill";
import { frame, select, specimen } from "../../test/stories/specimen";

export default {
  title: "Components/Identity",
  tags: ["autodocs"],
  decorators: [frame],
} satisfies Meta;

export const StatePill = specimen(
  { state: "running" },
  [
    "The label strips a leading • or ○ and surrounding whitespace, then capitalizes the first character; an empty result becomes Unknown.",
    "State matching is case-insensitive: running gets the green running tint, stopped stays neutral, and every other value uses inactive styling.",
    "A text label is always present; the status dot is decorative (aria-hidden) and color only reinforces the label.",
  ],
  ({ state }) => <Pill state={state} />,
  { state: select("running", "stopped", "starting", "stopping", "error", "") },
  {
    Running: { state: "running" },
    Stopped: { state: "stopped" },
    Starting: { state: "starting" },
    Error: { state: "error" },
    Unknown: { state: "" },
  },
);
