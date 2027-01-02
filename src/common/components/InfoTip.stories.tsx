import type { Meta } from "@storybook/react-vite";
import { expect, within } from "storybook/test";
import { ActionGroup } from "./ActionBar";
import InfoTip from "./InfoTip";
import { frame, specimen } from "../../test/stories/specimen";

export default {
  title: "Components/Feedback",
  tags: ["autodocs"],
  decorators: [frame],
} satisfies Meta;

const tip = specimen(
  { label: "Shell lets you choose the tools for your environment.", text: "Recommended" },
  [
    "The trigger is a focusable span with role=img, tabIndex=0, and the explanation as its aria-label—not a button—so it can sit inside clickable cards without nested controls.",
    "It opens on pointer enter or focus and closes on pointer leave, blur, or Escape.",
    "The bubble is portaled to document.body so cards and scroll containers cannot clip or cover it, and marked aria-hidden=true so the trigger's aria-label is the single announced explanation.",
    "Placement prefers below the trigger, flips above when space is tight, keeps 8px from viewport edges, and repositions on capture-phase scroll and resize.",
  ],
  ({ label, text }) => (
    <ActionGroup>
      <span>{text}</span>
      <InfoTip label={label} />
    </ActionGroup>
  ),
  undefined,
  {
    "Short hint": { text: "Clone mode", label: "Keeps the source folder read-only." },
    "Detailed explanation": {
      text: "Kit trust",
      label:
        "Discovery enablement and launch trust are separate. Disabling a provider never revokes trust for sandboxes that already allow its kits.",
    },
  },
);

export const InformationTip: typeof tip = {
  ...tip,
  async play({ canvas, canvasElement, args }) {
    const playground = within(canvas.getByRole("group", { name: "Playground" }));
    const trigger = playground.getByRole("img", { name: args.label });
    trigger.focus();
    await expect(trigger).toHaveFocus();
    await expect(
      await within(canvasElement.ownerDocument.body).findByText(args.label),
    ).toBeVisible();
  },
};
