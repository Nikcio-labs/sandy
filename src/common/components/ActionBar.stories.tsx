import type { Meta } from "@storybook/react-vite";
import { fn } from "storybook/test";
import { ActionBar as Bar, ActionGroup, HelpText, SectionHeader, StatusLine } from "./ActionBar";
import { Button } from "./Button";
import { Spinner } from "./Progress";
import { frame, select, specimen } from "../../test/stories/specimen";

export default {
  title: "Components/Layout",
  tags: ["autodocs"],
  decorators: [frame],
} satisfies Meta;

export const ActionBar = specimen(
  {
    align: "end" as "start" | "end",
    showStatus: false,
    onPrimary: fn(),
    onCancel: fn(),
  },
  [
    "Horizontal action row separating sibling controls cleanly with shared spacing. Pair with ActionGroup for tight 8px button clusters.",
  ],
  ({ align, showStatus, onPrimary, onCancel }) => (
    <div>
      <SectionHeader>
        <div>
          <h3>Save changes</h3>
          <HelpText>Review before applying changes to this environment.</HelpText>
        </div>
      </SectionHeader>
      {showStatus && (
        <StatusLine>
          <Spinner /> Saving…
        </StatusLine>
      )}
      <Bar align={align}>
        <ActionGroup>
          <Button onClick={onCancel}>Cancel</Button>
          <Button variant="primary" onClick={onPrimary}>
            Save
          </Button>
        </ActionGroup>
      </Bar>
    </div>
  ),
  { align: select("start", "end") },
  {
    Start: { align: "start" },
    End: { align: "end" },
    "With status": { align: "end", showStatus: true },
  },
);
