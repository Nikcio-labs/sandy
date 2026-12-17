import type { Meta } from "@storybook/react-vite";
import App from "../../../App";
import { compact, screen } from "./screen";

export default {
  title: "Windows/Dashboard",
  component: App,
} satisfies Meta<typeof App>;

export const Dashboard = screen("ready", [], /^experiments$/);
export const CompactDashboard = { ...Dashboard, globals: compact };
export const CompactInspector = {
  ...screen("ready", [/^web\b/], /Open sandbox/),
  globals: compact,
};
export const Filtered = screen("ready", [/^Stopped 1/], /Showing 1 of 2 sandboxes/);
export const Stopped = screen("ready", [/^experiments\b/], /Start sandbox/);
export const RemoveSandbox = screen("ready", [/^experiments\b/, "Remove"], /Remove experiments\?/);
export const AddServer = screen("ready", ["Add server"], /Add server to web/);
export const Empty = screen("empty", [], /Room for your next project/);
export const Unavailable = screen("error", [], /Could not reach the sandbox daemon/);
export const RestartService = screen("restart", [], /Restart service/);
export const ClipboardTip = screen("clipboard", [], /Paste screenshots into agent chats/);
