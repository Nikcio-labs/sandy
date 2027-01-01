import type { Meta } from "@storybook/react-vite";
import { fn } from "storybook/test";
import { PageHead } from "./PageHead";
import { frame, specimen } from "../../test/stories/specimen";

export default {
  title: "Components/Layout",
  tags: ["autodocs"],
  decorators: [frame],
} satisfies Meta;

export const PageHeading = specimen(
  {
    title: "Templates",
    subtitle: "Saved environments",
    actionLabel: "Create template",
    onAction: fn(),
  },
  [
    "A page has one primary heading. Optional subtitle text is a live status and an optional trailing action sits beside the title.",
  ],
  ({ actionLabel, onAction, ...args }) => (
    <PageHead
      {...args}
      action={
        actionLabel && (
          <button className="btn primary" type="button" onClick={onAction}>
            {actionLabel}
          </button>
        )
      }
    />
  ),
);
