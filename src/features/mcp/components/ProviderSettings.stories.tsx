import type { Meta } from "@storybook/react-vite";
import App from "../../../App";

import { screen } from "../../../test/stories/screen";

const catalog = ["MCP servers"];

export default { title: "Windows/MCP servers/Provider settings", component: App } satisfies Meta<
  typeof App
>;

function settings(provider: string, ready: RegExp, focus: string, description: string) {
  return screen(
    "ready",
    [
      ...catalog,
      new RegExp(`^${provider}\\b`),
      { reveal: `${provider} settings` },
      { scrollTo: focus },
    ],
    ready,
    undefined,
    description,
  );
}
export const AzureDevOps = {
  ...screen(
    "ready",
    [
      ...catalog,
      /^Azure DevOps/,
      { fill: /^Organization/, value: "contoso" },
      { reveal: "Azure DevOps settings" },
      { scrollTo: "Authentication" },
    ],
    /Default team/,
    undefined,
    "Azure DevOps server dialog with organization contoso entered and provider settings expanded, showing Authentication and default project and team fields.",
  ),
  name: "Azure DevOps",
};
export const Atlassian = settings(
  "Atlassian",
  /flat list/,
  "Expose all tools as a flat list",
  "Atlassian server dialog with provider settings expanded at the tool-listing option for exposing all tools as a flat list.",
);
export const BraveSearch = settings(
  "Brave Search",
  /Disabled tools/,
  "Enabled tools",
  "Brave Search server dialog with provider settings expanded at the enabled and disabled tool filters.",
);
export const BrowserPermissions = screen(
  "ready",
  [
    ...catalog,
    /^Playwright/,
    { reveal: "Playwright settings" },
    { reveal: "Network and permissions" },
    { scrollTo: "Browser permissions" },
  ],
  /Proxy bypass domains/,
  undefined,
  "Playwright server dialog with Network and permissions expanded, showing browser permissions and proxy bypass domains.",
);
export const Context7 = {
  ...settings(
    "Context7",
    /Context7 API key/,
    "Context7 API key (optional)",
    "Context7 server dialog with provider settings expanded at the optional Context7 API key field.",
  ),
  name: "Context7",
};
export const Datadog = settings(
  "Datadog",
  /Datadog site/,
  "Datadog site",
  "Datadog server dialog with provider settings expanded at the Datadog site selector for choosing the regional endpoint.",
);
export const Firecrawl = settings(
  "Firecrawl",
  /Self-hosted API URL/,
  "Integration name",
  "Firecrawl server dialog with provider settings expanded, showing the self-hosted API URL and integration name fields.",
);
export const GitHub = {
  ...settings(
    "GitHub",
    /Toolsets/,
    "Toolsets",
    "GitHub server dialog with provider settings expanded at the Toolsets field for configuring tool access.",
  ),
  name: "GitHub",
};
export const GitHubOAuth = {
  ...screen(
    "ready",
    [
      ...catalog,
      /^GitHub/,
      { reveal: "GitHub settings" },
      { role: "checkbox", name: /Use browser sign-in/ },
      { scrollTo: "OAuth client ID" },
    ],
    /OAuth scopes/,
    undefined,
    "GitHub server dialog with browser sign-in enabled, revealing callback port, OAuth client ID and secret, and scope fields.",
  ),
  name: "GitHub OAuth",
};
export const HuggingFace = settings(
  "Hugging Face",
  /Tool profile/,
  "Tool profile",
  "Hugging Face server dialog with provider settings expanded at the tool profile selector.",
);
export const Linear = settings(
  "Linear",
  /Read-only tools/,
  "Read-only tools",
  "Linear server dialog with provider settings expanded, showing the read-only tools toggle that updates the server URL.",
);
export const MicrosoftLearn = settings(
  "Microsoft Learn",
  /Search response token budget/,
  "Search response token budget",
  "Microsoft Learn server dialog with provider settings expanded at the search response token budget field.",
);
export const MongoDB = {
  ...settings(
    "MongoDB",
    /Atlas client secret/,
    "Atlas client ID",
    "MongoDB server dialog with provider settings expanded at the Atlas client ID and client secret fields.",
  ),
  name: "MongoDB",
};
export const Neon = settings(
  "Neon",
  /Database role/,
  "Database role",
  "Neon server dialog with provider settings expanded at the database role field.",
);
export const Perplexity = settings(
  "Perplexity",
  /API base URL/,
  "Timeout (ms)",
  "Perplexity server dialog with provider settings expanded, showing the API base URL and timeout fields.",
);
export const Playwright = settings(
  "Playwright",
  /Extra capabilities/,
  "Emulated device",
  "Playwright server dialog with provider settings expanded, showing emulated device and extra capability fields.",
);
export const PostHog = {
  ...settings(
    "PostHog",
    /Resources/,
    "Feature groups",
    "PostHog server dialog with provider settings expanded at feature groups, resources, and other URL options.",
  ),
  name: "PostHog",
};
export const Sentry = settings(
  "Sentry",
  /Enabled skills/,
  "Enabled skills",
  "Sentry server dialog with provider settings expanded at the enabled skills field.",
);
export const Stripe = settings(
  "Stripe",
  /Stripe agent API key/,
  "Stripe agent API key (optional)",
  "Stripe server dialog with provider settings expanded at the optional Stripe agent API key field.",
);
export const Supabase = settings(
  "Supabase",
  /Project reference/,
  "Project reference",
  "Supabase server dialog with provider settings expanded at the project reference field and read-only tool toggle.",
);
