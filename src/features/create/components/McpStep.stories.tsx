import type { Meta } from "@storybook/react-vite";
import App from "../../../App";
import { fail, screen } from "../../../test/stories/screen";
import { mcp } from "./CreatePage.story-helpers";

export default { title: "Windows/Create/Tool options", component: App } satisfies Meta<typeof App>;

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
