import type { Meta } from "@storybook/react-vite";
import App from "../../../App";
import { compact, fail, pending, screen, type Action } from "./screen";

export default {
  title: "Windows/Create",
  tags: ["autodocs"],
  component: App,
  parameters: {
    docs: {
      description: {
        component:
          "Guided sandbox and template creation wizard covering provider discovery, agent choice, tools and mixins, MCP servers, review, saving, and launch.",
      },
    },
  },
} satisfies Meta<typeof App>;

const create = ["Create sandbox"];
export const Discovery = screen(
  "ready",
  create,
  /nikcio\/docker-sandboxing/,
  undefined,
  "Create wizard's Providers step with the synthetic GitHub kit provider enabled and Next available to discover its kits.",
);
export const Agents = screen(
  "ready",
  [...create, "Next"],
  /Recommended/,
  undefined,
  "Create wizard's Agent step after provider discovery, showing built-in agents and workloads with shell marked Recommended.",
);
const mixins: Action[] = [
  ...create,
  "Next",
  { role: "radio", name: /^shell\b/ },
  "Choose tools",
  { role: "checkbox", name: /^Node\.js \/ PNPM/ },
];
const mcp: Action[] = [...mixins, "Choose MCP servers"];
const review: Action[] = [...mcp, "Review template", { project: "web-tools" }];
export const Mixins = screen(
  "ready",
  [
    ...mixins,
    { role: "checkbox", name: /^Rust \/ cargo/ },
    { role: "checkbox", name: /^GitHub git identity/ },
  ],
  /nodeVersion: lts/,
  undefined,
  "Create wizard's Tools step with shell selected and Node.js / PNPM, Rust / cargo, and GitHub git identity mixins chosen, showing the minimized Node.js / PNPM settings summary.",
);
export const CompactMixins = {
  ...Mixins,
  globals: compact,
  parameters: {
    docs: {
      description: {
        story:
          "Compact-window Tools step with shell selected and the Node.js / PNPM, Rust / cargo, and GitHub git identity mixins chosen.",
      },
    },
  },
};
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
export const McpServers = {
  ...screen(
    "ready",
    mcp,
    /notion/,
    undefined,
    "Create wizard's MCP servers step listing saved registrations (notion, linear, and filesystem) with Browse catalog and Review template actions.",
  ),
  name: "MCP Servers",
};
export const ProjectDetails = screen(
  "ready",
  review,
  /Save template/,
  undefined,
  "Review template step named web-tools with no host workspace, showing Save template and Save & launch actions.",
);
export const ProjectReview = screen(
  "ready",
  [...review, "Advanced"],
  /Advanced options/,
  undefined,
  "Review template step for web-tools with the Advanced sidebar open, showing save location, live environment file preview, and technical details.",
);
export const CompactAgents = {
  ...Agents,
  globals: compact,
  parameters: {
    docs: {
      description: {
        story:
          "Compact-window Agent step after provider discovery, showing the built-in agents and shell marked Recommended.",
      },
    },
  },
};
export const CompactReview = {
  ...ProjectDetails,
  globals: compact,
  parameters: {
    docs: {
      description: {
        story:
          "Compact-window Review template step named web-tools, showing the template details form and pinned save actions.",
      },
    },
  },
};
export const Finished = {
  ...screen(
    "ready",
    [...review, "Save template"],
    /Template saved/,
    undefined,
    "Finished panel after saving the web-tools template, showing the saved template summary, saved YAML disclosure, and Launch sandbox action.",
  ),
  name: "Template Saved",
};
export const Launched = {
  ...screen(
    "ready",
    [...review, "Save & launch"],
    /Sandbox launched/,
    undefined,
    "Launch screen after saving and launching the web-tools template, showing Sandbox launched, the CLI console, and View sandbox and Done actions.",
  ),
  name: "Sandbox Launched",
};
export const CompactLaunched = {
  ...Launched,
  globals: compact,
  parameters: {
    docs: {
      description: {
        story:
          "Compact-window launch screen after saving and launching the web-tools template, showing the Sandbox launched status and CLI console.",
      },
    },
  },
};

export const NoProviders = screen(
  "ready",
  create,
  /No providers are set up yet/,
  (mock) => {
    mock.handle("get_providers", () => []);
  },
  "With no discovery sources, the wizard points to Settings and blocks Next.",
);
export const NeedsTrust = screen(
  "ready",
  create,
  /Trust provider/,
  (mock) => {
    mock.handle("trusted_sources", () => []);
  },
  "An enabled repository can be discovered before the user grants launch trust.",
);
export const Discovering = screen(
  "ready",
  [...create, "Next"],
  /Loading kits/,
  pending("discover_kits"),
  "Provider controls are locked during discovery.",
);
export const DiscoveryFailed = screen(
  "ready",
  [...create, "Next"],
  /Retry discovery/,
  fail("discover_kits", "Provider unavailable."),
  "A discovery failure preserves provider choices and offers Retry discovery.",
);
export const NoAgentsMatch = screen(
  "ready",
  [...create, "Next", { fill: /Search agents and workloads/, value: "unlisted" }],
  /No matching agents/,
  undefined,
  "Clearing a failed search restores the agent grid.",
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
export const InvalidName = screen(
  "ready",
  [...mcp, "Review template", { project: "web tools" }],
  /Spaces aren’t allowed/,
  undefined,
  "A template name containing spaces shows inline feedback and blocks both save actions.",
);
export const Workspaces = screen(
  "ready",
  [
    ...review,
    "Add main workspace",
    { fill: /Main workspace folder/, value: "/home/user/web" },
    { role: "checkbox", name: /Clone mode/ },
    "Add additional workspace",
    { fill: /Host folder/, value: "/home/user/docs" },
    { fill: /Mount path in sandbox/, value: "/workspace/docs" },
    { role: "checkbox", name: /Read-only/ },
  ],
  /2 workspaces/,
  undefined,
  "A cloned main workspace and an additional read-only folder mounted at a custom path.",
);
export const InvalidSaveLocation = screen(
  "ready",
  [...review, "Advanced", { fill: /Template file path/, value: "relative.yaml" }],
  /Enter an absolute template file path/,
  undefined,
  "A relative save location stays editable in Advanced and prevents submission.",
);
export const SavedYaml = screen(
  "ready",
  [...review, "Save template", { reveal: "Show saved YAML" }],
  /schemaVersion/,
  undefined,
  "The finished panel exposes the saved environment file on request.",
);
export const ConfigureSecrets = screen(
  "ready",
  [
    ...create,
    "Next",
    { role: "radio", name: /^claude\b/ },
    "Choose tools",
    "Choose MCP servers",
    "Review template",
    { project: "agent-tools" },
    "Save & launch",
  ],
  /Anthropic access/,
  undefined,
  "A workload declaring credentials pauses for secret configuration before launch.",
);
export const SaveFailed = screen(
  "ready",
  [...review, "Save template"],
  /Folder unavailable/,
  fail("save_template", "Folder unavailable."),
  "A failed save keeps the project details available for correction.",
);
export const LaunchFailed = {
  ...screen(
    "ready",
    [...review, "Save & launch"],
    /Launch failed/,
    fail("launch_template", "Image unavailable."),
    "After saving, a failed launch keeps the console and retry actions visible at minimum window size.",
  ),
  globals: compact,
};
