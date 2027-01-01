import type { Meta } from "@storybook/react-vite";
import { expect, fn, within } from "storybook/test";
import { StatusStrip as Strip } from "./StatusStrip";
import { frame, specimen } from "../../test/stories/specimen";

export default {
  title: "Components/Feedback",
  tags: ["autodocs"],
  decorators: [frame],
} satisfies Meta;

const strip = specimen(
  {
    message: "Couldn’t refresh your sandboxes.",
    detail: "Could not reach the sandbox daemon. Check that Docker is running and try again.",
    actionLabel: "Try again",
    disabled: false,
    onAction: fn(),
  },
  [
    "StatusStrip always renders a fixed 36px slot, even when empty, so a strip appearing or clearing never shifts content below it.",
    "The sentence is the stable message in a role=status region; optional detail is clamped to one line with the full text in its title tooltip.",
    "The action button only renders when both actionLabel and onAction are supplied and can be disabled while retrying.",
  ],
  ({ message, ...args }) => (
    <div
      className={
        message
          ? ""
          : "[&_.status-slot]:rounded-md [&_.status-slot]:bg-surface [&_.status-slot]:outline-1 [&_.status-slot]:outline-dashed [&_.status-slot]:outline-field-border [&_.status-slot]:-outline-offset-1"
      }
    >
      <Strip {...args}>{message}</Strip>
    </div>
  ),
  undefined,
  {
    "No action": { actionLabel: "" },
    Retrying: { disabled: true, actionLabel: "Retrying…" },
    Empty: { message: "" },
  },
);

export const StatusStrip: typeof strip = {
  ...strip,
  async play({ args, canvas, userEvent }) {
    if (!args.message || !args.actionLabel) return;
    const playground = within(canvas.getByRole("group", { name: "Playground" }));
    args.onAction.mockClear();
    await userEvent.click(playground.getByRole("button", { name: args.actionLabel }));
    await expect(args.onAction).toHaveBeenCalledTimes(args.disabled ? 0 : 1);
  },
};
