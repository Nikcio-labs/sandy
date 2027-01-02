import type { Meta } from "@storybook/react-vite";
import { fn } from "storybook/test";
import { CommandCopy as Row } from "./CommandCopy";
import { frame, specimen } from "../../test/stories/specimen";

export default {
  title: "Components/Actions",
  tags: ["autodocs"],
  decorators: [frame],
} satisfies Meta;

export const CommandCopy = specimen(
  {
    command: "ssh web.sbx",
    label: "Copy command",
    onCopy: fn(),
  },
  ["Monospace command row with a named icon button that delegates copying to the caller."],
  (args) => <Row {...args} />,
  undefined,
  {
    Short: { command: "ssh web.sbx" },
    Long: { command: "sbx launch --template /home/user/.config/sandy/templates/web.yaml" },
  },
);
