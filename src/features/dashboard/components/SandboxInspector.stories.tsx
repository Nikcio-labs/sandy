import type { Meta } from "@storybook/react-vite";
import App from "../../../App";

import { fail, pending, screen } from "../../../test/stories/screen";

export default { title: "Windows/Dashboard/Lifecycle", component: App } satisfies Meta<typeof App>;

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
export const RemoveSandbox = screen(
  "ready",
  [/^experiments\b/, "Remove"],
  /Remove experiments\?/,
  undefined,
  "Remove confirmation dialog for the stopped experiments sandbox, warning that deleting it removes its internal files while shared workspace files remain.",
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
