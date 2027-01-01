import type { Meta } from "@storybook/react-vite";
import App from "../../../App";

import { fail, pending, screen } from "../../../test/stories/screen";

const saved = ["MCP servers", /^Saved \(/];

export default { title: "Windows/MCP servers/Access", component: App } satisfies Meta<typeof App>;

export const SignIn = screen(
  "ready",
  [...saved, /^linear/],
  /Not used in any sandbox\./,
  undefined,
  "Linear server pane showing Sign-in needed, a Sign in action, and that it is not used in any sandbox.",
);
export const SignedIn = screen(
  "ready",
  [...saved, /^linear/, "Sign in"],
  /Signed in to linear/,
  undefined,
  "A successful sign-in enables adding Linear to a running sandbox.",
);
export const SignInFailed = screen(
  "ready",
  [...saved, /^linear/, "Sign in"],
  /Couldn’t sign in/,
  fail("authorize_mcp_server", "Sign-in cancelled."),
  "After a sign-in failure the server still requires consent.",
);
export const Connected = screen(
  "ready",
  [...saved, /^notion/],
  /Stop using/,
  undefined,
  "Notion server pane showing the running web sandbox that uses it and the Stop using detach action.",
);
export const CheckingUsage = screen(
  "ready",
  [...saved, /^notion/],
  /Checking sandboxes/,
  pending("mcp_server_sandboxes"),
  "Usage remains pending until attached sandboxes are known.",
);
export const UsageFailed = screen(
  "ready",
  [...saved, /^notion/],
  /Usage unavailable/,
  fail("mcp_server_sandboxes", "Usage unavailable."),
  "An unavailable usage check must not imply the server is unused.",
);
export const SandboxPicker = {
  ...screen(
    "ready",
    [...saved, /^filesystem/],
    /Add to sandbox/,
    undefined,
    "Saved filesystem server pane showing Not used in any sandbox, the running web sandbox in the Add to sandbox selector, and the Add to sandbox button, distinct from the Dashboard Add server picker.",
  ),
  name: "Add to Sandbox",
};
export const NoRunningSandbox = screen(
  "ready",
  ["Stop", { scrollTo: "Stopped web." }, ...saved, /^filesystem/],
  /Start a sandbox to use this server/,
  undefined,
  "If all sandboxes are stopped, access is unavailable until one starts.",
);
export const Attached = screen(
  "ready",
  [...saved, /^filesystem/, "Add to sandbox"],
  /Stop using/,
  undefined,
  "The attached sandbox appears in the usage list after adding the saved server.",
);
export const Detached = screen(
  "ready",
  [...saved, /^notion/, /Stop using/],
  /Not used in any sandbox/,
  undefined,
  "Stopping use keeps the saved registration and clears its attachment.",
);
export const Remove = screen(
  "ready",
  [...saved, /^notion/, "Remove server"],
  /Remove notion\?/,
  undefined,
  "Remove server confirmation dialog for notion, warning that existing sandboxes keep using it.",
);
