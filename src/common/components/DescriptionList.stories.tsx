import type { Meta } from "@storybook/react-vite";
import { DescriptionList as List } from "./DescriptionList";
import { frame, specimen } from "../../test/stories/specimen";

export default {
  title: "Components/Identity",
  tags: ["autodocs"],
  decorators: [frame],
} satisfies Meta;

export const DescriptionList = specimen(
  { agent: "claude", workspace: "/home/user/projects/web", state: "Running" },
  ["Key-value grid aligning muted labels beside wrapping values and inline code paths."],
  ({ agent, workspace, state }) => (
    <List>
      <dt>Agent</dt>
      <dd>{agent}</dd>
      <dt>Workspace</dt>
      <dd>
        <code>{workspace}</code>
      </dd>
      <dt>State</dt>
      <dd>{state}</dd>
    </List>
  ),
  undefined,
  {
    Mountless: { agent: "shell", workspace: "None (mountless)", state: "Stopped" },
    "Long path": {
      agent: "opencode",
      workspace: "/home/user/projects/very-long-workspace-directory-name/apps/web",
      state: "Running",
    },
  },
);
