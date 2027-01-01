import type { Meta } from "@storybook/react-vite";
import App from "../../../App";
import { sandboxRows } from "../../fixtures";
import { compact, fail, pending, screen } from "./screen";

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
export const CompactDashboard = {
  ...Dashboard,
  globals: compact,
  parameters: {
    docs: {
      description: {
        story:
          "Compact-window dashboard showing the full-width sandbox list with running web and stopped experiments rows and their Open and Start actions.",
      },
    },
  },
};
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
export const Filtered = screen(
  "ready",
  [/^Stopped 1/],
  /Showing 1 of 2 sandboxes/,
  undefined,
  "Dashboard filtered to stopped sandboxes, showing only the stopped experiments sandbox and a count of one of two sandboxes.",
);
export const Stopped = screen(
  "ready",
  [/^experiments\b/],
  /Start sandbox/,
  undefined,
  "Stopped experiments sandbox selected in the dashboard inspector, showing its stopped state and Start and Remove actions instead of running controls.",
);
export const RemoveSandbox = screen(
  "ready",
  [/^experiments\b/, "Remove"],
  /Remove experiments\?/,
  undefined,
  "Remove confirmation dialog for the stopped experiments sandbox, warning that deleting it removes its internal files while shared workspace files remain.",
);
export const AddServer = screen(
  "ready",
  ["Add server"],
  /Add server to web/,
  undefined,
  "Add server picker opened from the running web sandbox inspector, listing saved MCP registrations that can be attached to web.",
);
export const Empty = screen(
  "empty",
  [],
  /Room for your next project/,
  undefined,
  "Empty dashboard with no sandboxes, showing the Room for your next project prompt and Create sandbox action in place of the list.",
);
export const Unavailable = screen(
  "error",
  [],
  /Could not reach the sandbox daemon/,
  undefined,
  "Dashboard failed first load with the sandbox daemon unreachable, showing the load error status strip and Try again instead of sandbox rows.",
);
export const RestartService = screen(
  "restart",
  [],
  /Restart service/,
  undefined,
  "Dashboard daemon-restart alert after an sbx CLI update while the service still runs the previous build, offering Restart service.",
);
export const ClipboardTip = screen(
  "clipboard",
  [],
  /Paste screenshots into agent chats/,
  undefined,
  "Dashboard with the one-time clipboard image-paste tip over the ready sandbox list, offering Open Settings and dismissal.",
);

export const Loading = screen(
  "ready",
  [],
  /Your sandboxes/,
  pending("sandboxes"),
  "The first list request reserves space for the rows and inspector.",
);
export const SetupBanner = screen(
  "login",
  [],
  /Finish setting up Sandy/,
  undefined,
  "Signed-out users can still inspect the list and reopen setup.",
  "main",
);
export const NoMatches = screen(
  "ready",
  [{ fill: /Search sandboxes/, value: "absent" }],
  /No matching sandboxes/,
  undefined,
  "A failed search offers Clear search instead of the empty-list call to action.",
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
export const RefreshFailed = screen(
  "ready",
  ["Refresh sandboxes"],
  /Refresh unavailable/,
  (mock) => {
    let initial = true;
    mock.handle("sandboxes", () => {
      if (!initial) throw new Error("Refresh unavailable");
      initial = false;
      return sandboxRows;
    });
  },
  "A failed refresh preserves the last rows below the retry strip.",
);
export const Stopping = screen(
  "ready",
  ["Stop"],
  /^Restart$/,
  pending("stop_sandbox"),
  "The initiating action spins while other actions for this sandbox are locked.",
);
export const StopFailed = screen(
  "ready",
  ["Stop"],
  /Stop unavailable/,
  fail("stop_sandbox", "Stop unavailable"),
  "A failed stop reports an error without changing the last known running state.",
);
export const Started = screen(
  "ready",
  [/^experiments\b/, "Start sandbox"],
  /Started experiments\./,
  undefined,
  "Starting a stopped sandbox replaces Remove with running actions.",
);
export const Restarted = screen(
  "ready",
  ["Restart"],
  /Restarted web\./,
  undefined,
  "Restart leaves the running sandbox selected and announces success.",
);
export const Removed = screen(
  "ready",
  [/^experiments\b/, "Remove", "Remove sandbox"],
  /Removed experiments\./,
  undefined,
  "After confirmation only the remaining sandbox is listed.",
);
export const RemovalFailed = screen(
  "ready",
  [/^experiments\b/, "Remove", "Remove sandbox"],
  /Couldn’t remove this sandbox/,
  fail("remove_sandbox", "Sandbox busy."),
  "A failed removal keeps the confirmation open with its error.",
);
