import type { Meta } from "@storybook/react-vite";
import App from "../../../App";
import { mcpServersResponse } from "../../../test/fixtures";
import { fail, screen } from "../../../test/stories/screen";

export default {
  title: "Windows/MCP servers",
  tags: ["autodocs"],
  component: App,
  parameters: {
    docs: {
      description: {
        component:
          "MCP servers catalog, custom server setup, provider settings, saved registrations, sign-in, sandbox access, and template selection.",
      },
    },
  },
} satisfies Meta<typeof App>;

const catalog = ["MCP servers"];
const saved = [...catalog, /^Saved \(/];
export const Catalog = screen(
  "ready",
  catalog,
  /Azure DevOps/,
  undefined,
  "MCP servers catalog listing bundled remote and local presets, with search and Custom server actions.",
);
export const NoMatches = screen(
  "ready",
  [...catalog, { fill: /Search catalog/, value: "missing" }],
  /No matching servers/,
  undefined,
  "MCP servers catalog after searching for a term with no matches, showing No matching servers and Clear search.",
);
export const Unavailable = screen(
  "ready",
  catalog,
  /Couldn’t load saved servers/,
  fail("mcp_servers", "Gateway offline."),
  "The catalog remains available when registrations cannot be read.",
);
export const Saved = screen(
  "ready",
  saved,
  /Sign-in needed/,
  undefined,
  "Saved server registrations list showing notion, linear with Sign-in needed, and filesystem, with search and refresh controls.",
);
export const SavedNoMatches = screen(
  "ready",
  [...saved, { fill: /Search servers/, value: "absent" }],
  /No matches/,
  undefined,
  "An unmatched saved-server query can be cleared without changing registrations.",
);
export const Empty = screen(
  "ready",
  [...catalog, /^Saved/],
  /No servers yet/,
  (mock) => {
    mock.handle("mcp_servers", () => []);
  },
  "An empty saved list points back to the catalog.",
);
export const StatusTones = screen(
  "ready",
  saved,
  /Expired/,
  (mock) => {
    mock.handle("mcp_servers", () => [
      ...mcpServersResponse,
      { name: "archived", transport: "remote http", status: "expired" },
      { name: "preview", transport: "local stdio", status: "unknown" },
    ]);
  },
  "Ready, attention, error and neutral status tones always include text.",
);
