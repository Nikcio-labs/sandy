import type { Meta } from "@storybook/react-vite";
import App from "../../../App";
import { compact, screen, type Action } from "./screen";

export default {
  title: "Windows/MCP servers",
  component: App,
} satisfies Meta<typeof App>;

const catalog = ["MCP servers"];
const saved = [...catalog, /^Saved \(/];
const custom = [...catalog, "Custom server"];
const review: Action[] = [
  "Templates",
  "Create template",
  "Next",
  { role: "radio", name: /^shell\b/ },
  "Choose tools",
  "Review template",
  { project: "web-tools" },
];

export const Catalog = screen("ready", catalog, /Azure DevOps/);
export const CompactCatalog = { ...Catalog, globals: compact, tags: ["compact"] };
export const NoMatches = screen(
  "ready",
  [...catalog, { fill: /Search catalog/, value: "missing" }],
  /No matching servers/,
);
export const WebServer = screen("ready", custom, /Server URL/);
export const DockerPackage = screen(
  "ready",
  [...custom, { role: "radio", name: /Docker package/ }],
  /Package URL/,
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
);
export const RemoteAuthentication = screen(
  "ready",
  [...catalog, /^Linear/, { reveal: "Advanced" }, { scrollTo: "OAuth scopes" }],
  /Callback port/,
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
);

function settings(provider: string, ready: RegExp, focus: string) {
  return screen(
    "ready",
    [
      ...catalog,
      new RegExp(`^${provider}\\b`),
      { reveal: `${provider} settings` },
      { scrollTo: focus },
    ],
    ready,
  );
}
export const AzureDevOps = screen(
  "ready",
  [
    ...catalog,
    /^Azure DevOps/,
    { fill: /^Organization/, value: "contoso" },
    { reveal: "Azure DevOps settings" },
    { scrollTo: "Authentication" },
  ],
  /Default team/,
);
export const GitHub = settings("GitHub", /Toolsets/, "Toolsets");
export const GitHubOAuth = screen(
  "ready",
  [
    ...catalog,
    /^GitHub/,
    { reveal: "GitHub settings" },
    { role: "checkbox", name: /Use browser sign-in/ },
    { scrollTo: "OAuth client ID" },
  ],
  /OAuth scopes/,
);
export const Playwright = settings("Playwright", /Extra capabilities/, "Emulated device");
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
);
export const MongoDB = settings("MongoDB", /Atlas client secret/, "Atlas client ID");
export const BraveSearch = settings("Brave Search", /Disabled tools/, "Enabled tools");
export const Firecrawl = settings("Firecrawl", /Self-hosted API URL/, "Integration name");
export const Perplexity = settings("Perplexity", /API base URL/, "Timeout (ms)");
export const Supabase = settings("Supabase", /Project reference/, "Project reference");
export const Linear = settings("Linear", /Read-only tools/, "Read-only tools");
export const Atlassian = settings("Atlassian", /flat list/, "Expose all tools as a flat list");
export const PostHog = settings("PostHog", /Resources/, "Feature groups");
export const HuggingFace = settings("Hugging Face", /Tool profile/, "Tool profile");
export const MicrosoftLearn = settings(
  "Microsoft Learn",
  /Search response token budget/,
  "Search response token budget",
);
export const Datadog = settings("Datadog", /Datadog site/, "Datadog site");
export const Stripe = settings("Stripe", /Stripe agent API key/, "Stripe agent API key (optional)");
export const Context7 = settings("Context7", /Context7 API key/, "Context7 API key (optional)");
export const Neon = settings("Neon", /Database role/, "Database role");
export const Sentry = settings("Sentry", /Enabled skills/, "Enabled skills");
export const LaunchSettings = screen(
  "ready",
  [...catalog, /^Playwright/, { reveal: "Advanced" }, { scrollTo: "Arguments (one per line)" }],
  /Add variable/,
);
export const Saved = screen("ready", saved, /Sign-in needed/);
export const SignIn = screen("ready", [...saved, /^linear/], /Not used in any sandbox\./);
export const Connected = screen("ready", [...saved, /^notion/], /Stopping removes/);
export const Remove = screen("ready", [...saved, /^notion/, "Remove server"], /Remove notion\?/);
export const SandboxPicker = screen("ready", ["Add server"], /filesystem/);
export const TemplateCatalog = screen("ready", [...review, "Browse catalog"], /MCP catalog/);
export const CompactTemplateCatalog = { ...TemplateCatalog, globals: compact, tags: ["compact"] };
export const TemplateSelection = screen(
  "ready",
  [...review, "Browse catalog", /^Sentry/, "Add & select", { scrollTo: "sentry" }],
  /1 selected/,
);
