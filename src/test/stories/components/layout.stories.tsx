import type { Meta } from "@storybook/react-vite";
import { fn } from "storybook/test";
import { Avatar } from "../../../common/components/Avatar";
import BootSplash from "../../../common/components/BootSplash";
import { PageHead } from "../../../common/components/PageHead";
import { Pane, PaneHeader as Header } from "../../../common/components/Pane";
import { storyRules } from "../behavior";
import { frame, select, specimen } from "./specimen";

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
  storyRules.detailPane,
  ({ leading, ...args }) => (
    <Header
      {...args}
      active={false}
      subtitleRole="status"
      leading={leading && <Avatar name="web" />}
    />
  ),
  { headingLevel: select(1, 2) },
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
  storyRules.detailPane,
  ({ actionLabel, onEdit, ...args }) => (
    <div className="pane-demo">
      <Pane
        {...args}
        actions={
          actionLabel && (
            <button className="btn" type="button" onClick={onEdit}>
              {actionLabel}
            </button>
          )
        }
      >
        <dl className="details">
          <dt>Agent</dt>
          <dd>claude</dd>
          <dt>Workspace</dt>
          <dd>
            <code>/home/user/projects/web</code>
          </dd>
          <dt>State</dt>
          <dd>Running</dd>
        </dl>
      </Pane>
    </div>
  ),
);

const splash = specimen({ transparent: false }, storyRules.splash, (args) => (
  <div className="splash-preview">
    <BootSplash {...args} />
  </div>
));
export const Splash = {
  ...splash,
  // Transparent mode changes the document root, so isolate it from other Docs specimens.
  parameters: {
    ...splash.parameters,
    docs: {
      description: { story: storyRules.splash[0] },
      story: { inline: false, height: "440px" },
    },
  },
};
