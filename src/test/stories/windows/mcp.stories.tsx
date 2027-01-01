import type { Meta } from "@storybook/react-vite";
import App from "../../../App";
import { mcpServersResponse } from "../../fixtures";
import { compact, fail, pending, screen, type Action } from "./screen";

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
const custom = [...catalog, "Custom server"];
const templateMcp: Action[] = [
  "Templates",
  "Create template",
  "Next",
  { role: "radio", name: /^shell\b/ },
  "Choose tools",
  "Choose MCP servers",
];

export const Catalog = screen(
  "ready",
  catalog,
  /Azure DevOps/,
  undefined,
  "MCP servers catalog listing bundled remote and local presets, with search and Custom server actions.",
);
export const CompactCatalog = {
  ...Catalog,
  globals: compact,
  parameters: {
    docs: {
      description: {
        story:
          "Compact-window MCP servers catalog showing the catalog grid, search, and Custom server action.",
      },
    },
  },
};
export const NoMatches = screen(
  "ready",
  [...catalog, { fill: /Search catalog/, value: "missing" }],
  /No matching servers/,
  undefined,
  "MCP servers catalog after searching for a term with no matches, showing No matching servers and Clear search.",
);
export const WebServer = screen(
  "ready",
  custom,
  /Server URL/,
  undefined,
  "Custom server dialog in Web server mode, showing the name and Server URL fields.",
);
export const DockerPackage = screen(
  "ready",
  [...custom, { role: "radio", name: /Docker package/ }],
  /Package URL/,
  undefined,
  "Custom server dialog switched to Docker package mode, showing the package manifest URL field.",
);
export const LocalApp = screen(
  "ready",
  [
    ...custom,
    { role: "radio", name: /Local app/ },
    "Add variable",
    { scrollTo: "Variables (optional)" },
  ],
  /Add variable/,
  undefined,
  "Custom server dialog in Local app mode after adding a variable row, scrolled to the Variables section for environment values.",
);
export const RemoteAuthentication = screen(
  "ready",
  [...catalog, /^Linear/, { reveal: "Advanced" }, { scrollTo: "OAuth scopes" }],
  /Callback port/,
  undefined,
  "Linear server dialog with Advanced remote connection settings expanded, showing callback port, OAuth scopes, and custom header controls.",
);
export const RequestHeaders = screen(
  "ready",
  [
    ...catalog,
    /^Context7/,
    { reveal: "Advanced" },
    "Add header",
    { fill: /HTTP header name/, value: "Authorization" },
    { fill: /HTTP header value/, value: "Bearer example-key" },
    { scrollTo: "Add header" },
  ],
  /Existing secrets/,
  undefined,
  "Context7 server dialog with a custom Authorization header added in Advanced and the existing-secrets notice visible.",
);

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
export const Playwright = settings(
  "Playwright",
  /Extra capabilities/,
  "Emulated device",
  "Playwright server dialog with provider settings expanded, showing emulated device and extra capability fields.",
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
export const MongoDB = {
  ...settings(
    "MongoDB",
    /Atlas client secret/,
    "Atlas client ID",
    "MongoDB server dialog with provider settings expanded at the Atlas client ID and client secret fields.",
  ),
  name: "MongoDB",
};
export const BraveSearch = settings(
  "Brave Search",
  /Disabled tools/,
  "Enabled tools",
  "Brave Search server dialog with provider settings expanded at the enabled and disabled tool filters.",
);
export const Firecrawl = settings(
  "Firecrawl",
  /Self-hosted API URL/,
  "Integration name",
  "Firecrawl server dialog with provider settings expanded, showing the self-hosted API URL and integration name fields.",
);
export const Perplexity = settings(
  "Perplexity",
  /API base URL/,
  "Timeout (ms)",
  "Perplexity server dialog with provider settings expanded, showing the API base URL and timeout fields.",
);
export const Supabase = settings(
  "Supabase",
  /Project reference/,
  "Project reference",
  "Supabase server dialog with provider settings expanded at the project reference field and read-only tool toggle.",
);
export const Linear = settings(
  "Linear",
  /Read-only tools/,
  "Read-only tools",
  "Linear server dialog with provider settings expanded, showing the read-only tools toggle that updates the server URL.",
);
export const Atlassian = settings(
  "Atlassian",
  /flat list/,
  "Expose all tools as a flat list",
  "Atlassian server dialog with provider settings expanded at the tool-listing option for exposing all tools as a flat list.",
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
export const HuggingFace = settings(
  "Hugging Face",
  /Tool profile/,
  "Tool profile",
  "Hugging Face server dialog with provider settings expanded at the tool profile selector.",
);
export const MicrosoftLearn = settings(
  "Microsoft Learn",
  /Search response token budget/,
  "Search response token budget",
  "Microsoft Learn server dialog with provider settings expanded at the search response token budget field.",
);
export const Datadog = settings(
  "Datadog",
  /Datadog site/,
  "Datadog site",
  "Datadog server dialog with provider settings expanded at the Datadog site selector for choosing the regional endpoint.",
);
export const Stripe = settings(
  "Stripe",
  /Stripe agent API key/,
  "Stripe agent API key (optional)",
  "Stripe server dialog with provider settings expanded at the optional Stripe agent API key field.",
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
export const Neon = settings(
  "Neon",
  /Database role/,
  "Database role",
  "Neon server dialog with provider settings expanded at the database role field.",
);
export const Sentry = settings(
  "Sentry",
  /Enabled skills/,
  "Enabled skills",
  "Sentry server dialog with provider settings expanded at the enabled skills field.",
);
export const LaunchSettings = screen(
  "ready",
  [...catalog, /^Playwright/, { reveal: "Advanced" }, { scrollTo: "Arguments (one per line)" }],
  /Add variable/,
  undefined,
  "Playwright server dialog with Advanced launch settings expanded, showing the program arguments field and the Variables section with Add variable.",
);
export const Saved = screen(
  "ready",
  saved,
  /Sign-in needed/,
  undefined,
  "Saved server registrations list showing notion, linear with Sign-in needed, and filesystem, with search and refresh controls.",
);
export const SignIn = screen(
  "ready",
  [...saved, /^linear/],
  /Not used in any sandbox\./,
  undefined,
  "Linear server pane showing Sign-in needed, a Sign in action, and that it is not used in any sandbox.",
);
export const Connected = screen(
  "ready",
  [...saved, /^notion/],
  /Stop using/,
  undefined,
  "Notion server pane showing the running web sandbox that uses it and the Stop using detach action.",
);
export const Remove = screen(
  "ready",
  [...saved, /^notion/, "Remove server"],
  /Remove notion\?/,
  undefined,
  "Remove server confirmation dialog for notion, warning that existing sandboxes keep using it.",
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
export const TemplateCatalog = screen(
  "ready",
  [...templateMcp, "Browse catalog"],
  /MCP catalog/,
  undefined,
  "Create wizard's MCP servers step with the catalog dialog open for browsing and adding a saved server to a new template.",
);
export const CompactTemplateCatalog = {
  ...TemplateCatalog,
  globals: compact,
  parameters: {
    docs: {
      description: {
        story: "Compact-window Create wizard MCP servers step with the catalog dialog open.",
      },
    },
  },
};
export const TemplateSelection = screen(
  "ready",
  [...templateMcp, "Browse catalog", /^Sentry/, "Add & select", { scrollTo: "sentry" }],
  /1 selected/,
  undefined,
  "Create wizard's MCP servers step after adding Sentry from the catalog, showing one selected server and the new sentry registration card.",
);

function hosted(provider: string) {
  return screen(
    "ready",
    [...catalog, new RegExp(`^${provider}\\b`)],
    /Server URL/,
    undefined,
    `${provider} preset with the hosted endpoint and optional advanced web settings.`,
  );
}

export const Notion = hosted("Notion");
export const Figma = hosted("Figma");
export const Vercel = hosted("Vercel");
export const GitLab = { ...hosted("GitLab"), name: "GitLab" };
export const ClickUp = { ...hosted("ClickUp"), name: "ClickUp" };
export const Grafana = hosted("Grafana");
export const CloudflareDocs = hosted("Cloudflare Docs");
export const Airtable = hosted("Airtable");
export const Canva = hosted("Canva");
export const Miro = hosted("Miro");
export const Zapier = hosted("Zapier");
export const DockerReleases = screen(
  "ready",
  [...catalog, /^Docker Releases/],
  /Package URL/,
  undefined,
  "Bundled Docker Releases manifest with its package URL.",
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
export const Unavailable = screen(
  "ready",
  catalog,
  /Couldn’t load saved servers/,
  fail("mcp_servers", "Gateway offline."),
  "The catalog remains available when registrations cannot be read.",
);
export const SavedNoMatches = screen(
  "ready",
  [...saved, { fill: /Search servers/, value: "absent" }],
  /No matches/,
  undefined,
  "An unmatched saved-server query can be cleared without changing registrations.",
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
export const SignedIn = screen(
  "ready",
  [...saved, /^linear/, "Sign in"],
  /Signed in to linear/,
  undefined,
  "A successful sign-in enables adding Linear to a running sandbox.",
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
export const InvalidServer = screen(
  "ready",
  [...custom, { fill: /^Name$/, value: "notion" }],
  /That name is already saved/,
  undefined,
  "A duplicate registration name is marked invalid before submission.",
);
export const SignInFailed = screen(
  "ready",
  [...saved, /^linear/, "Sign in"],
  /Couldn’t sign in/,
  fail("authorize_mcp_server", "Sign-in cancelled."),
  "After a sign-in failure the server still requires consent.",
);
export const NoRunningSandbox = screen(
  "ready",
  ["Stop", { scrollTo: "Stopped web." }, ...saved, /^filesystem/],
  /Start a sandbox to use this server/,
  undefined,
  "If all sandboxes are stopped, access is unavailable until one starts.",
);
