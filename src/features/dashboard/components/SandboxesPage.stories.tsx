import type { Meta } from "@storybook/react-vite";
import App from "../../../App";
import { sandboxRows } from "../../../test/fixtures";
import { compact, screen } from "../../../test/stories/screen";

export default {
  title: "Windows/Dashboard",
  tags: ["autodocs"],
  component: App,
  parameters: {
    docs: {
      description: {
        component:
          "Sandbox dashboard with its list, inspector, filtering, lifecycle actions, MCP server picker, and empty, error, restart, and clipboard-tip states.",
      },
    },
  },
} satisfies Meta<typeof App>;

export const Dashboard = screen(
  "ready",
  [],
  /^experiments$/,
  undefined,
  "Populated dashboard with the running web sandbox previewed in the inspector and the stopped experiments sandbox in the list, with row and inspector lifecycle actions.",
);
export const CompactInspector = {
  ...screen(
    "ready",
    [/^web\b/],
    /^Restart$/,
    undefined,
    "Compact-window sandbox inspector with workspace details, MCP servers, Stop, Restart and the last-used launch method.",
  ),
  globals: compact,
};
export const Stopped = screen(
  "ready",
  [/^experiments\b/],
  /Start sandbox/,
  undefined,
  "Stopped experiments sandbox selected in the dashboard inspector, showing its stopped state and Start and Remove actions instead of running controls.",
);
export const MultipleWorkspaces = screen(
  "ready",
  [],
  /^Workspaces$/,
  (mock) => {
    mock.handle("sandboxes", () => [
      { ...sandboxRows[0], workspaces: ["/home/user/web", "/home/user/docs"] },
    ]);
  },
  "Each workspace receives its own line in the inspector.",
);
export const Filtered = screen(
  "ready",
  [/^Stopped 1/],
  /Showing 1 of 2 sandboxes/,
  undefined,
  "Dashboard filtered to stopped sandboxes, showing only the stopped experiments sandbox and a count of one of two sandboxes.",
);
export const NoMatches = screen(
  "ready",
  [{ fill: /Search sandboxes/, value: "absent" }],
  /No matching sandboxes/,
  undefined,
  "A failed search offers Clear search instead of the empty-list call to action.",
);
export const AddServer = screen(
  "ready",
  ["Add server"],
  /Add server to web/,
  undefined,
  "Add server picker opened from the running web sandbox inspector, listing saved MCP registrations that can be attached to web.",
);
