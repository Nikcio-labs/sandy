import type { Meta } from "@storybook/react-vite";
import { frame, specimen } from "../test/stories/specimen";

export default {
  title: "Components/Feedback",
  tags: ["autodocs"],
  decorators: [frame],
} satisfies Meta;

export const Notice = specimen(
  { text: "Finish setting up Sandy to create sandboxes." },
  ["Use a plain notice for guidance that does not require immediate action."],
  ({ text }) => <div className="banner">{text}</div>,
);
