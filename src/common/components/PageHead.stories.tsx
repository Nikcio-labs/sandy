import type { Meta } from "@storybook/react-vite";
import { fn } from "storybook/test";
import { Button } from "./Button";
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
          <Button variant="primary" onClick={onAction}>
            {actionLabel}
          </Button>
        )
      }
    />
  ),
  undefined,
  {
    "Title only": { title: "Settings", subtitle: "", actionLabel: "" },
    "With subtitle": { title: "Sandboxes", subtitle: "3 running", actionLabel: "" },
    "With action": {
      title: "Templates",
      subtitle: "Saved environments",
      actionLabel: "Create template",
    },
  },
);
