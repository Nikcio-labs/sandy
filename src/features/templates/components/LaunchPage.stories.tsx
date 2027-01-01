import type { Meta } from "@storybook/react-vite";
import App from "../../../App";
import { fail, screen } from "../../../test/stories/screen";

export default { title: "Windows/Templates/Launch", component: App } satisfies Meta<typeof App>;

const templates = ["Templates", /^Web app/];

export const Launch = screen(
  "ready",
  [...templates, "Launch"],
  /Continue to secrets/,
  undefined,
  "Launch pane for the Web app template with the suggested sandbox name, workspace folder, MCP servers, and Continue to secrets action.",
);
export const LaunchSecrets = screen(
  "ready",
  [...templates, "Launch", "Continue to secrets"],
  /Anthropic access/,
  undefined,
  "Secrets step for the Web app launch listing the required Anthropic access secret before the sandbox is created.",
);
export const MountlessLaunch = screen(
  "ready",
  ["Templates", "Launch Scratch"],
  /^Launch sandbox$/,
  undefined,
  "A mountless template has no workspace override or credential step.",
);
export const Resume = screen(
  "ready",
  ["Templates", "Launch Web app", { fill: /Sandbox name/, value: "web" }],
  /Resume web/,
  undefined,
  "A matching sandbox name locks workspace choices and skips secret setup.",
);
export const Launched = screen(
  "ready",
  ["Templates", "Launch Scratch", "Launch sandbox"],
  /View sandbox/,
  undefined,
  "A completed launch keeps the console open until the user chooses the dashboard handoff.",
);
export const LaunchFailed = screen(
  "ready",
  ["Templates", "Launch Scratch", "Launch sandbox"],
  /Retry launch/,
  fail("launch_template", "Image unavailable."),
  "Launch failure keeps the last attempt visible and offers retry.",
);
