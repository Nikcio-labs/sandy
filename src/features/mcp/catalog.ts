import type { McpServer } from "../../domain/mcp";

type Preset = {
  id: string;
  title: string;
  description: string;
} & (
  | { kind: "remote" | "manifest"; url: string }
  | {
      kind: "command";
      command: string;
      args: string[];
      instructions: string;
      organization?: boolean;
      secret?: { key: string; label: string };
    }
);

function web(id: string, title: string, description: string, url: string): Preset {
  return { id, title, description, kind: "remote", url };
}

export const catalog: Preset[] = [
  web("linear", "Linear", "Issues, cycles and projects", "https://mcp.linear.app/mcp"),
  {
    id: "azure-devops",
    title: "Azure DevOps",
    description: "Boards, repos and pipelines",
    kind: "command",
    command: "npx",
    args: ["-y", "@azure-devops/mcp", "{organization}"],
    organization: true,
    instructions:
      "Requires Node.js 20 or later. By default, Microsoft opens your browser when you first use a tool.",
  },
  web("notion", "Notion", "Pages, databases and docs", "https://mcp.notion.com/mcp"),
  web("sentry", "Sentry", "Errors, traces and releases", "https://mcp.sentry.dev/mcp"),
  {
    id: "github",
    title: "GitHub",
    description: "Code, issues and pull requests",
    kind: "command",
    command: "docker",
    args: ["run", "-i", "--rm", "ghcr.io/github/github-mcp-server"],
    secret: { key: "GITHUB_PERSONAL_ACCESS_TOKEN", label: "Personal access token" },
    instructions:
      "Start Docker and enter a personal access token, or choose browser sign-in in GitHub settings.",
  },
  web("atlassian", "Atlassian", "Jira and Confluence", "https://mcp.atlassian.com/v2/mcp"),
  web("figma", "Figma", "Design files and components", "https://mcp.figma.com/mcp"),
  web("context7", "Context7", "Library docs and code samples", "https://mcp.context7.com/mcp"),
  {
    id: "playwright",
    title: "Playwright",
    description: "Browser automation and testing",
    kind: "command",
    command: "npx",
    args: ["-y", "@playwright/mcp@latest"],
    instructions:
      "Requires Node.js and a local browser. Playwright controls the browser on this computer.",
  },
  web("supabase", "Supabase", "Postgres projects and schemas", "https://mcp.supabase.com/mcp"),
  web("stripe", "Stripe", "Payments and customers", "https://mcp.stripe.com"),
  web("vercel", "Vercel", "Projects, deployments and logs", "https://mcp.vercel.com"),
  web("gitlab", "GitLab", "Issues and merge requests", "https://gitlab.com/api/v4/mcp"),
  web("clickup", "ClickUp", "Tasks, lists and workspaces", "https://mcp.clickup.com/mcp"),
  web("grafana", "Grafana", "Dashboards and metrics", "https://mcp.grafana.com/mcp"),
  web("datadog", "Datadog", "Logs, metrics and incidents", "https://mcp.datadoghq.com/v1/mcp"),
  web("posthog", "PostHog", "Analytics and feature flags", "https://mcp.posthog.com/mcp"),
  web("neon", "Neon", "Serverless Postgres branches", "https://mcp.neon.tech/mcp"),
  web(
    "cloudflare",
    "Cloudflare Docs",
    "Workers and platform guides",
    "https://docs.mcp.cloudflare.com/mcp",
  ),
  web("airtable", "Airtable", "Bases, tables and records", "https://mcp.airtable.com/mcp"),
  web("canva", "Canva", "Designs and presentations", "https://mcp.canva.com/mcp"),
  web("miro", "Miro", "Boards and diagrams", "https://mcp.miro.com/"),
  web("zapier", "Zapier", "Automations across apps", "https://mcp.zapier.com/api/v1/connect"),
  web("huggingface", "Hugging Face", "Models, datasets and Spaces", "https://huggingface.co/mcp"),
  web(
    "microsoft-learn",
    "Microsoft Learn",
    "Microsoft docs and examples",
    "https://learn.microsoft.com/api/mcp",
  ),
  {
    id: "mongodb",
    title: "MongoDB",
    description: "Database queries and Atlas",
    kind: "command",
    command: "npx",
    args: ["-y", "mongodb-mcp-server@latest"],
    secret: { key: "MDB_MCP_CONNECTION_STRING", label: "Connection string" },
    instructions:
      "Requires Node.js. Use a mongodb:// or mongodb+srv:// connection string, or configure Atlas credentials or named connections in MongoDB settings. Read-only by default.",
  },
  {
    id: "brave",
    title: "Brave Search",
    description: "Web, image and news search",
    kind: "command",
    command: "npx",
    args: ["-y", "@brave/brave-search-mcp-server", "--transport", "stdio"],
    secret: { key: "BRAVE_API_KEY", label: "Brave Search API key" },
    instructions:
      "Requires Node.js. Paste your Brave Search API key or choose a key file in Brave Search settings.",
  },
  {
    id: "firecrawl",
    title: "Firecrawl",
    description: "Extract content from websites",
    kind: "command",
    command: "npx",
    args: ["-y", "firecrawl-mcp@latest"],
    secret: { key: "FIRECRAWL_API_KEY", label: "Firecrawl API key" },
    instructions:
      "Requires Node.js. Use an fc- key from Firecrawl, or configure OAuth or a self-hosted endpoint in Firecrawl settings.",
  },
  {
    id: "perplexity",
    title: "Perplexity",
    description: "Web research and citations",
    kind: "command",
    command: "npx",
    args: ["-y", "@perplexity-ai/mcp-server"],
    secret: { key: "PERPLEXITY_API_KEY", label: "Perplexity API key" },
    instructions: "Requires Node.js and an API key from the Perplexity console.",
  },
  {
    id: "docker",
    title: "Docker Releases",
    description: "Docker Desktop release notes",
    kind: "manifest",
    url: "https://registry.modelcontextprotocol.io/v0.1/servers/io.github.dockersamples%2Fmcp-docker-release-information/versions/latest",
  },
];

export type Setup = Preset | "custom";

export function suggestedName(preset: Setup, servers: McpServer[]) {
  if (preset === "custom") return "";
  const taken = new Set(servers.map(({ name }) => name));
  let name = preset.id;
  for (let n = 2; taken.has(name); n++) name = `${preset.id}-${n}`;
  return name;
}

export function logo(id: string) {
  return id === "context7" || id === "firecrawl"
    ? new URL(`./logos/${id}.png`, import.meta.url).href
    : new URL(`./logos/${id}.svg`, import.meta.url).href;
}
