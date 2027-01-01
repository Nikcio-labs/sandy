import type { Meta } from "@storybook/react-vite";
import { fn } from "storybook/test";
import { Button } from "./Button";
import { Avatar } from "./Avatar";
import { DescriptionList } from "./DescriptionList";
import { Pane, PaneHeader as Header } from "./Pane";
import { frame, select, specimen } from "../../test/stories/specimen";

export default {
  title: "Components/Layout",
  tags: ["autodocs"],
  decorators: [frame],
} satisfies Meta;

const rules = [
  "Pane is a full-window section named by its label that replaces the host list; the header stays pinned above the scrollable body, and a hairline appears once the body scrolls.",
  "The back button is labeled Back to <backLabel>; optional leading, context, subtitle, and actions fill the header.",
  "The heading has tabIndex=-1 and receives focus once when the pane becomes active; setting active=false resets focus-on-open for the next activation.",
];

export const PaneHeader = specimen(
  {
    label: "Creating web",
    backLabel: "Templates",
    context: "Launch template",
    subtitle: "Preparing the sandbox…",
    leading: true,
    headingLevel: 1 as 1 | 2,
    backDisabled: true,
    scrolled: true,
    onBack: fn(),
  },
  rules,
  ({ leading, ...args }) => (
    <Header
      {...args}
      active={false}
      subtitleRole="status"
      leading={leading && <Avatar name="web" />}
    />
  ),
  { headingLevel: select(1, 2) },
  {
    Minimal: { context: "", subtitle: "", leading: false, backDisabled: false, scrolled: false },
    "With breadcrumb": { context: "Create a sandbox", subtitle: "", leading: false, backDisabled: false },
    "Back disabled": { backDisabled: true, subtitle: "Launching…" },
  },
);

export const DetailPane = specimen(
  {
    label: "Web app",
    backLabel: "Templates",
    context: "",
    subtitle: "",
    actionLabel: "Edit",
    onBack: fn(),
    onEdit: fn(),
  },
  rules,
  ({ actionLabel, onEdit, ...args }) => (
    <div className="pane-demo flex h-[280px] flex-col overflow-hidden rounded-window border border-line bg-paper [&_.pane]:[--gutter:22px]">
      <Pane
        {...args}
        active={false}
        actions={
          actionLabel && (
            <Button onClick={onEdit}>
              {actionLabel}
            </Button>
          )
        }
      >
        <DescriptionList>
          <dt>Agent</dt>
          <dd>claude</dd>
          <dt>Workspace</dt>
          <dd>
            <code>/home/user/projects/web</code>
          </dd>
          <dt>State</dt>
          <dd>Running</dd>
        </DescriptionList>
      </Pane>
    </div>
  ),
  undefined,
  {
    "With action": { actionLabel: "Edit" },
    "With context & subtitle": {
      context: "Saved template",
      subtitle: "Kit v2 · Updated recently",
      actionLabel: "Launch",
    },
  },
);
