import type { Meta } from "@storybook/react-vite";
import { SwitchField } from "./SwitchField";
import { frame, specimen } from "../../test/stories/specimen";

export default {
  title: "Components/Selection",
  tags: ["autodocs"],
  decorators: [frame],
} satisfies Meta;

export const Switch = specimen(
  { label: "Enabled", checked: true, disabled: false },
  ["The switch is a button with role=switch. Its aria-checked value follows the visible thumb."],
  (args, update) => <SwitchField {...args} onChange={(checked) => update({ checked })} />,
  undefined,
  {
    Off: { checked: false },
    "Disabled on": { disabled: true, checked: true },
    "Disabled off": { disabled: true, checked: false },
  },
);
