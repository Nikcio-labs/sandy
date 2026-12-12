/**
 * Raw IPC responses for the browser test bridge, shaped exactly like the
 * backend's serialized command results. Tests mount the real app, so these
 * fixtures exercise the same domain mappings as the desktop client.
 */

import type { DebugLogEntry } from "../domain/diagnostics";
import type { CatalogDto, KitArgumentsDto, KitOptionDto, ProviderDto } from "../domain/ipc/catalog";
import type { McpServerDto } from "../domain/ipc/mcp";
import type { ConnectionInfoDto, SandboxInfoDto, SetupStatusDto } from "../domain/ipc/sandbox";
import type { SavedTemplateDto, TemplateDetailsDto } from "../domain/ipc/templates";
import type { SettingRecordDto } from "../domain/ipc/settings";

export const setupCompleteResponse: SetupStatusDto = {
  sbx_installed: true,
  signed_in: true,
  image_paste_on: true,
  ssh_set_up: true,
  auth_explanation: null,
  ssh_explanation: null,
  warnings: [],
  issues: [],
};

export const setupImagePasteOffResponse: SetupStatusDto = {
  ...setupCompleteResponse,
  image_paste_on: false,
};

export const setupLoginPendingResponse: SetupStatusDto = {
  sbx_installed: true,
  signed_in: false,
  image_paste_on: false,
  ssh_set_up: false,
  auth_explanation: null,
  ssh_explanation: null,
  warnings: [],
  issues: [],
};

export const setupCliMissingResponse: SetupStatusDto = {
  sbx_installed: false,
  signed_in: false,
  image_paste_on: false,
  ssh_set_up: false,
  auth_explanation: null,
  ssh_explanation: null,
  warnings: [],
  issues: [],
};

const FIXTURE_REPOSITORY = "nikcio/docker-sandboxing";
const FIXTURE_PROVIDER_ID = "nikcio-docker-sandboxing";

/** Newest first, matching GitHub's tag order as the provider editor sees it. */
export const providerTags = ["v1.2.0", "v1.1.0", "v1.0.0"] as const;
export const latestProviderReference = providerTags[0];
export const previousProviderReference = providerTags[1];

/**
 * Discovery resolves a provider reference to a commit and pins every kit
 * source to it. v1.1.0 and v1.0.0 use the repository's real tag commits;
 * v1.2.0 is the fixture's synthetic next release.
 */
export const providerCommits: Record<(typeof providerTags)[number], string> = {
  "v1.2.0": "9e6d1a4f0c2b7d538a41e6c9f0b7d2a8c3e5f124",
  "v1.1.0": "48ec5a1dfdf4d7d086f92dca6a15c6b1eca4d4a2",
  "v1.0.0": "a21fe7967dd2f45cddd9d8205e38d5a92a2d6409",
};

export const providersResponse: ProviderDto[] = [
  {
    id: FIXTURE_PROVIDER_ID,
    label: FIXTURE_REPOSITORY,
    kind: "github",
    repository: FIXTURE_REPOSITORY,
    reference: "",
    enabled: true,
  },
];

export const githubSource = (commit: string, directory: string) =>
  `git+https://github.com/${FIXTURE_REPOSITORY}.git#ref=${encodeURIComponent(commit)}&dir=${encodeURIComponent(directory)}`;

type CommitReference = {
  commit: string;
  /** The tag or manual reference discovery resolved the commit from. */
  reference: string | null;
};

function resolveProviderReference(reference?: string | null): CommitReference {
  const requested = reference?.trim() ?? "";
  if (requested in providerCommits) {
    return {
      commit: providerCommits[requested as (typeof providerTags)[number]],
      reference: requested,
    };
  }
  // An unpinned provider or a manual branch/commit resolves to the newest
  // fixture release. A raw commit keeps itself as the reference, like the
  // backend's manual-reference discovery.
  return {
    commit:
      requested && /^[0-9a-f]{7,40}$/i.test(requested)
        ? requested
        : providerCommits[latestProviderReference],
    reference: requested || latestProviderReference,
  };
}

const kitOption = (
  resolved: CommitReference,
  values: Omit<KitOptionDto, "id" | "provider_id" | "reference" | "source"> & {
    directory: string;
  },
): KitOptionDto => {
  const { directory, ...kit } = values;
  const source = githubSource(resolved.commit, directory);
  return {
    ...kit,
    id: `${FIXTURE_PROVIDER_ID}:${source}`,
    source,
    provider_id: FIXTURE_PROVIDER_ID,
    reference: resolved.reference,
  };
};

const githubAccessArguments = [
  {
    name: "GITHUB_ORG",
    description: "Organization or user whose repositories the sandbox may access.",
    required: false,
    default: "nikcio",
    choices: [],
  },
];

const nodeToolchainArguments = [
  {
    name: "NODE_VERSION",
    description: "Node.js major version installed in the sandbox.",
    required: true,
    default: "22",
    choices: ["20", "22", "24"],
  },
];

/**
 * Discovery output for one provider reference. Both mixins move together
 * because their sources embed the same resolved commit, which also changes
 * their ids.
 */
export function providerCatalog(reference?: string | null): CatalogDto {
  const resolved = resolveProviderReference(reference);
  return {
    kits: [
      kitOption(resolved, {
        name: "Claude Code",
        description: "Anthropic's Claude Code agent with the Docker sandbox toolchain.",
        directory: "agents/claude-code",
        schema_version: 2,
        kind: "agent",
        required_agent: null,
        arguments: [],
      }),
      kitOption(resolved, {
        name: "Codex",
        description: "OpenAI Codex CLI tuned for sandboxed repositories.",
        directory: "agents/codex",
        schema_version: 2,
        kind: "agent",
        required_agent: null,
        arguments: [],
      }),
      kitOption(resolved, {
        name: "GitHub access",
        description: "Mounts GitHub credentials and configures the gh CLI.",
        directory: "mixins/github-access",
        schema_version: 2,
        kind: "mixin",
        required_agent: null,
        arguments: githubAccessArguments,
      }),
      kitOption(resolved, {
        name: "Node toolchain",
        description: "Preinstalls Node.js and pnpm for JavaScript projects.",
        directory: "mixins/node-toolchain",
        schema_version: 2,
        kind: "mixin",
        required_agent: null,
        arguments: nodeToolchainArguments,
      }),
      kitOption(resolved, {
        name: "Fullstack workload",
        description: "A v3 workload with a dev server and database sidecar.",
        directory: "workloads/fullstack",
        schema_version: 3,
        kind: "workload",
        required_agent: null,
        arguments: [
          {
            name: "PORT",
            description: "Port the dev server listens on.",
            required: true,
            default: "3000",
            choices: [],
          },
        ],
      }),
      // Discovery always appends the built-in workloads, even when the
      // provider itself returns no kits.
      {
        id: "builtin:shell",
        name: "shell",
        description: "Built-in shell agent (v3)",
        source: "shell",
        schema_version: 3,
        kind: "workload",
        provider_id: "builtin",
        required_agent: null,
        reference: null,
        arguments: [],
      },
    ],
    warnings: [],
  };
}

export const catalogResponse: CatalogDto = providerCatalog(latestProviderReference);

const mixinNamed = (catalog: CatalogDto, name: string): KitOptionDto => {
  const mixin = catalog.kits.find((kit) => kit.kind === "mixin" && kit.name === name);
  if (!mixin) throw new Error(`Fixture catalog has no ${name} mixin.`);
  return mixin;
};

const latestCatalog = providerCatalog(latestProviderReference);
const previousCatalog = providerCatalog(previousProviderReference);

/** Web app was saved before the provider moved to v1.2.0. */
const webAppAgent = latestCatalog.kits.find((kit) => kit.name === "Claude Code");
if (!webAppAgent) throw new Error("Fixture catalog has no Claude Code agent.");
const webAppMixins = [
  mixinNamed(previousCatalog, "GitHub access"),
  mixinNamed(previousCatalog, "Node toolchain"),
];
const webAppArguments: KitArgumentsDto = {
  [webAppMixins[0].id]: { GITHUB_ORG: "sandy-labs" },
  [webAppMixins[1].id]: { NODE_VERSION: "20" },
};

const plainScalar = (value: string) =>
  value.length > 0 &&
  value === value.trim() &&
  !/[\n\r\t]/.test(value) &&
  !/^[-?:,[\]{}#&*!|>'"%@`]/.test(value) &&
  !/: | #/.test(value);

// serde_yaml emits plain scalars unless quoting is required. Fixture values are
// synthetic and simple, so the fallback only covers empty or hostile input.
const quote = (value: string) => (plainScalar(value) ? value : JSON.stringify(value));
const escape = (value: string) => value.replace(/\$\{\{/g, () => "$${{");

/**
 * Mirror the backend's environment rendering: the agent's kit line first,
 * then each mixin in selection order, sorted arguments, and a version comment
 * after every sha-pinned source. A raw-commit reference repeats the sha, so
 * it is omitted just like the backend's renderer.
 */
export function templateYaml({
  name,
  agent,
  agentKit,
  workspace,
  mixins = [],
  arguments: values = {},
  mcpServers = [],
}: {
  name: string;
  agent: string;
  agentKit?: KitOptionDto;
  workspace: string;
  mixins?: KitOptionDto[];
  arguments?: KitArgumentsDto;
  mcpServers?: string[];
}): string {
  const lines = ['schemaVersion: "1"', `name: ${quote(name)}`, `agent: ${quote(escape(agent))}`];
  if (workspace) lines.push(`workspace: ${quote(escape(workspace))}`);
  const kits = [...(agentKit ? [agentKit] : []), ...mixins];
  if (kits.length) {
    lines.push("kits:");
    for (const kit of kits) {
      const args = Object.entries(values[kit.id] ?? {}).sort(([left], [right]) =>
        left.localeCompare(right),
      );
      const comment =
        kit.reference &&
        kit.source.includes("#ref=") &&
        kit.reference !== kit.source.split("#ref=")[1]?.split("&")[0]
          ? ` # ${kit.reference}`
          : "";
      if (!args.length) {
        lines.push(`  - ${quote(escape(kit.source))}${comment}`);
      } else {
        lines.push(`  - source: ${quote(escape(kit.source))}${comment}`, "    args:");
        for (const [name, value] of args) {
          lines.push(`      ${quote(name)}: ${quote(escape(value))}`);
        }
      }
    }
  }
  if (mcpServers.length) {
    const token =
      typeof navigator !== "undefined" && /Windows/i.test(navigator.userAgent)
        ? "%SBX_SANDBOX_NAME%"
        : "$SBX_SANDBOX_NAME";
    lines.push("lifecycle:", "  postCreate:");
    for (const server of mcpServers) {
      lines.push(
        "    - name: Load MCP server tools",
        `      command: ${quote(`sbx mcp load "${server}" --sandbox "${token}"`)}`,
        "      timeout: 3m",
      );
    }
  }
  return `${lines.join("\n")}\n`;
}

export const yamlFor = (name: string, agent: string, workspace: string) =>
  templateYaml({ name, agent, workspace });

export const templatesResponse: SavedTemplateDto[] = [
  {
    id: "tpl-1",
    name: "Web app",
    path: "/home/user/.local/share/sandy/templates/web-app.yaml",
    agent: "claude-code",
    workspace: "/home/user/projects/web",
    kit_version: 2,
    content: templateYaml({
      name: "Web app",
      agent: webAppAgent.name,
      agentKit: webAppAgent,
      workspace: "/home/user/projects/web",
      mixins: webAppMixins,
      arguments: webAppArguments,
      mcpServers: ["notion"],
    }),
    mcp_servers: ["notion"],
  },
  {
    id: "tpl-2",
    name: "Scratch",
    path: "/home/user/.local/share/sandy/templates/scratch.yaml",
    agent: "shell",
    workspace: "",
    kit_version: 2,
    content: yamlFor("Scratch", "shell", ""),
    mcp_servers: [],
  },
];

const templateDetails: Record<string, Omit<TemplateDetailsDto, "template">> = {
  "tpl-1": {
    agent: webAppAgent,
    mixins: webAppMixins,
    arguments: webAppArguments,
  },
  // The Scratch summary is an older built-in slug; its editable metadata still
  // comes from the discovered catalog, matching the fixture's documented gap.
  "tpl-2": {
    agent: catalogResponse.kits[0],
    mixins: [],
    arguments: {},
  },
};

export const templateDetailsResponse = (template: SavedTemplateDto): TemplateDetailsDto => {
  const details = templateDetails[template.id] ?? {
    agent: catalogResponse.kits[0],
    mixins: [],
    arguments: {},
  };
  return structuredClone({ template, ...details });
};

export const sandboxRows: SandboxInfoDto[] = [
  {
    name: "web",
    state: "running",
    agent: "claude-code",
    workspace: "/home/user/projects/web",
  },
  {
    name: "experiments",
    state: "stopped",
    agent: "opencode",
    workspace: "",
  },
];

export const connectionInfoResponse = (name: string): ConnectionInfoDto => ({
  host: `${name}.sbx`,
  user: "_default_user_",
  command: `ssh ${name}.sbx`,
});

export const mcpServersResponse: McpServerDto[] = [
  { name: "notion", transport: "remote http", status: "ready" },
  { name: "linear", transport: "remote http", status: "needs-auth" },
  { name: "filesystem", transport: "local stdio", status: "ready" },
];

export const settingsResponse: SettingRecordDto[] = [
  {
    key: "clipboard.imagePaste",
    type: "bool",
    description: "Allow pasting images from the clipboard into agent chats.",
    default: false,
    value: true,
    source: "override",
  },
  {
    key: "sandbox.cpuCount",
    type: "int",
    description: "CPU cores assigned to each sandbox microVM.",
    default: 4,
    source: "default",
  },
  {
    key: "agent.default",
    type: "string",
    description: "Agent selected when a template names none.",
    default: "claude-code",
    value: "claude-code",
    source: "default",
  },
  {
    key: "daemon.endpoint",
    type: "string",
    description: "Daemon socket the CLI talks to.",
    default: "",
    source: "managed",
    error: "Managed by your organization",
  },
];

export const debugLog: string = (
  [
    {
      timestamp: "2026-10-28T09:12:40.120Z",
      kind: "cli",
      summary: "sbx ls --json",
      outcome: "ok",
    },
    {
      timestamp: "2026-10-28T09:12:44.880Z",
      kind: "http",
      summary: "GET /repos/nikcio/docker-sandboxing/tags",
      outcome: "ok",
    },
    {
      timestamp: "2026-10-28T09:13:01.004Z",
      kind: "command",
      summary: "start_sandbox",
      detail: "sbx run --detach --name web failed (exit 1):\nport already in use",
      outcome: "error",
    },
  ] satisfies DebugLogEntry[]
)
  .map((entry) => JSON.stringify(entry))
  .join("\n");

const providerReference = (providers: unknown): string | null => {
  if (!Array.isArray(providers)) return null;
  const enabled = providers.filter(
    (provider): provider is ProviderDto =>
      !!provider && typeof provider === "object" && (provider as ProviderDto).enabled !== false,
  );
  const provider = enabled.find((candidate) => candidate.kind === "github") ?? enabled[0];
  return provider?.reference ?? null;
};

export const defaultHandlers: Record<string, (args: Record<string, unknown>) => unknown> = {
  check_setup: () => setupCompleteResponse,
  sandboxes: () => sandboxRows,
  start_sandbox: () => "Started",
  stop_sandbox: () => "Stopped",
  restart_sandbox: () => "Restarted",
  open_terminal: () => {},
  connection_info: (args) => connectionInfoResponse(args.name as string),
  list_templates: () => templatesResponse,
  template_warnings: () => [],
  read_template_details: (args) => {
    const template =
      templatesResponse.find((candidate) => candidate.id === args.id) ?? templatesResponse[0];
    return templateDetailsResponse(template);
  },
  get_providers: () => providersResponse,
  save_providers: (args) => args.providers,
  trusted_sources: () => [
    `github.com/${FIXTURE_REPOSITORY}`,
    `github.com/${FIXTURE_REPOSITORY}.git`,
  ],
  trust_source: (args) => `Trusted github.com/${String(args.repository)}`,
  provider_versions: () => [...providerTags],
  discover_kits: (args) => providerCatalog(providerReference(args.providers)),
  list_settings: () => settingsResponse,
  get_preferences: () => ({ clipboard_tip_dismissed: false }),
  dismiss_clipboard_tip: () => ({ clipboard_tip_dismissed: true }),
  read_debug_log: () => debugLog,
  clear_debug_log: () => {},
  debug_log_dir: () => "/home/user/.local/share/sandy/logs",
};
