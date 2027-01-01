import type { Meta } from "@storybook/react-vite";
import App from "../../../App";
import { fail, screen } from "./screen";

import { mixins, mcp } from "./wizard";

export default { title: "Windows/Create/Tool options", component: App } satisfies Meta<typeof App>;

export const MixinVersion = screen(
  "ready",
  [...mixins, { select: { name: /Node\.js \/ PNPM version/i, value: "v3.1.3" } }],
  /Update to v4\.0\.0/,
  undefined,
  "Tools step with Node.js / PNPM switched to release v3.1.3, revealing the Update to v4.0.0 action in its version picker.",
);
export const ToolSettings = screen(
  "ready",
  [...mixins, { role: "checkbox", name: /^Rust \/ cargo/ }, /^Rust \/ cargo$/],
  /rustVersion/,
  undefined,
  "Tools step with the Rust / cargo settings expanded, showing its rustVersion input alongside the selected Node.js / PNPM tool.",
);
export const NoServers = screen(
  "ready",
  mcp,
  /No servers on this computer/,
  (mock) => {
    mock.handle("mcp_servers", () => []);
  },
  "With no saved registrations, browse the catalog or proceed directly to review.",
);
export const ServersFailed = screen(
  "ready",
  mcp,
  /Couldn’t load saved servers/,
  fail("mcp_servers", "Gateway unavailable."),
  "The registration list has its own retry when the gateway cannot be read.",
);
