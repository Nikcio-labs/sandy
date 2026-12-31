/** Raw IPC responses for the browser test bridge, shaped exactly like the backend's serialized command results. Tests mount the real app, so these fixtures exercise the same domain mappings as the desktop client. */

import { parse as parseYaml } from "yaml";
import type { DebugLogEntry } from "../domain/diagnostics";
import type { McpServerDto } from "../domain/ipc/mcp";
import type { CatalogDto, KitArgumentsDto, KitOptionDto, ProviderDto } from "../domain/ipc/catalog";
import type { ConnectionInfoDto, SandboxInfoDto, SetupStatusDto } from "../domain/ipc/sandbox";
import type { SecretListDto } from "../domain/ipc/secrets";
import type {
  SavedTemplateDto,
  TemplateCredentialDto,
  TemplateDetailsDto,
  WorkspaceMountDto,
} from "../domain/ipc/templates";
import type { SettingRecordDto } from "../domain/ipc/settings";
import {
  BUILTIN_AGENT_CREDENTIALS,
  BUILTIN_AGENT_NAMES,
  NIKCIO_PROVIDER_KITS,
} from "./fixtureCatalog";
import { realSettingsResponse } from "./fixtureSettings";

export const setupCompleteResponse: SetupStatusDto = {
  sbx_installed: true,
  signed_in: true,
  image_paste_on: true,
  ssh_set_up: true,
  daemon_restart_required: false,
  auth_explanation: null,
  ssh_explanation: null,
  warnings: [],
  issues: [],
};

export const setupDaemonRestartResponse: SetupStatusDto = {
  ...setupCompleteResponse,
  daemon_restart_required: true,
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
  daemon_restart_required: false,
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
  daemon_restart_required: false,
  auth_explanation: null,
  ssh_explanation: null,
  warnings: [],
  issues: [],
};

const FIXTURE_REPOSITORY = "nikcio/docker-sandboxing";
const FIXTURE_PROVIDER_ID = "nikcio-docker-sandboxing";

/** Newest first, matching GitHub's tag order for `nikcio/docker-sandboxing`. */
export const providerTags = [
  "v4.0.0",
  "v3.1.3",
  "v3.1.2",
  "v3.1.1",
  "v3.1.0",
  "v3.0.0",
  "v2.3.0",
  "v1.1.0",
  "v1.0.0",
] as const;
export const latestProviderReference = providerTags[0];
export const previousProviderReference = providerTags[1];

/** Discovery resolves a provider reference to a commit and pins every kit source to it. Commits match the real tags on `nikcio/docker-sandboxing`. */
export const providerCommits: Record<(typeof providerTags)[number], string> = {
  "v4.0.0": "0bdc64f6485b5d4aa492e34519f3bce5585443bc",
  "v3.1.3": "36fd09d430297d7d1da3a4130c3ee958eabae8c4",
  "v3.1.2": "ab95cfb4db5ceead2249f26bdf1a3bb55fac6016",
  "v3.1.1": "f95a8312651a9d51302e6e6a7cdf3f55a5627cb5",
  "v3.1.0": "1e8f121a930a6fca8deaa9a2f95a3f9542a26164",
  "v3.0.0": "0ed6b4533e82324e92d02c025946b7830eb452e2",
  "v2.3.0": "ee3edc28fc2a5bed3803819cee7e4f21d8d0b5c0",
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
  // An unpinned provider or a manual branch/commit resolves to the newest fixture release. A raw commit keeps itself as the reference, like the backend's manual-reference discovery.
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

/** Discovery output for one provider reference: all mixins discovered in `nikcio/docker-sandboxing` (both v2 and v3 schemas) followed by every built-in v3 agent from `src-tauri/src/catalog/mod.rs`. */
export function providerCatalog(reference?: string | null): CatalogDto {
  const resolved = resolveProviderReference(reference);
  return {
    kits: [
      ...NIKCIO_PROVIDER_KITS.map((definition) => kitOption(resolved, definition)),
      ...BUILTIN_AGENT_NAMES.map(
        (name): KitOptionDto => ({
          id: `builtin:${name}`,
          name,
          display_name: null,
          description: `Built-in ${name} agent (v3)`,
          source: name,
          schema_version: 3,
          kind: "workload",
          provider_id: "builtin",
          required_agent: null,
          reference: null,
          arguments: [],
          credentials: structuredClone(BUILTIN_AGENT_CREDENTIALS[name] ?? []),
        }),
      ),
    ],
    warnings: [],
  };
}

export const catalogResponse: CatalogDto = providerCatalog(latestProviderReference);

const builtinAgent = (catalog: CatalogDto, name: string): KitOptionDto => {
  const agent = catalog.kits.find((kit) => kit.provider_id === "builtin" && kit.name === name);
  if (!agent) throw new Error(`Fixture catalog has no built-in ${name} agent.`);
  return agent;
};

const mixinNamed = (catalog: CatalogDto, name: string, schemaVersion = 3): KitOptionDto => {
  const mixin = catalog.kits.find(
    (kit) => kit.kind === "mixin" && kit.name === name && kit.schema_version === schemaVersion,
  );
  if (!mixin) throw new Error(`Fixture catalog has no v${schemaVersion} ${name} mixin.`);
  return mixin;
};

const latestCatalog = providerCatalog(latestProviderReference);
const previousCatalog = providerCatalog(previousProviderReference);

/** Web app was saved before the provider moved to v4.0.0. */
const webAppAgent = builtinAgent(latestCatalog, "claude");
const scratchAgent = builtinAgent(latestCatalog, "shell");
const webAppMixins = [
  mixinNamed(previousCatalog, "github-cli", 3),
  mixinNamed(previousCatalog, "node", 3),
  mixinNamed(previousCatalog, "rust", 3),
];
const webAppArguments: KitArgumentsDto = {
  [webAppMixins[1].id]: { nodeVersion: "22", pnpmVersion: "10" },
  [webAppMixins[2].id]: { profile: "default", rustVersion: "1.85.0" },
};

const plainScalar = (value: string) =>
  value.length > 0 &&
  value === value.trim() &&
  !/[\n\r\t]/.test(value) &&
  !/^[-?:,[\]{}#&*!|>'"%@`]/.test(value) &&
  !/: | #/.test(value);

// serde_yaml emits plain scalars unless quoting is required. Fixture values are synthetic and simple, so the fallback only covers empty or hostile input.
const quote = (value: string) => (plainScalar(value) ? value : JSON.stringify(value));
const escape = (value: string) => value.replace(/\$\{\{/g, () => "$${{");

/** Mirror the backend's environment rendering: the agent's kit line first, then each mixin in selection order, sorted arguments, and a version comment after every sha-pinned source. A raw-commit reference repeats the sha, so it is omitted just like the backend's renderer. */
export function templateYaml({
  name,
  agent,
  agentKit,
  workspace,
  workspaceClone = false,
  additionalWorkspaces = [],
  mixins = [],
  arguments: values = {},
  mcpServers = [],
}: {
  name: string;
  agent: string;
  agentKit?: KitOptionDto;
  workspace: string;
  workspaceClone?: boolean;
  additionalWorkspaces?: WorkspaceMountDto[];
  mixins?: KitOptionDto[];
  arguments?: KitArgumentsDto;
  mcpServers?: string[];
}): string {
  const lines = ['schemaVersion: "1"', `name: ${quote(name)}`, `agent: ${quote(escape(agent))}`];
  if (workspace) {
    if (workspaceClone) {
      lines.push("workspace:", `  path: ${quote(escape(workspace))}`, "  clone: true");
    } else {
      lines.push(`workspace: ${quote(escape(workspace))}`);
    }
  }
  if (additionalWorkspaces.length) {
    lines.push("additionalWorkspaces:");
    for (const mount of additionalWorkspaces) {
      lines.push(`  - path: ${quote(escape(mount.path))}`);
      if (mount.target) lines.push(`    target: ${quote(escape(mount.target))}`);
      if (mount.read_only) lines.push("    readOnly: true");
    }
  }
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

export function resolveFixtureCredentials(
  agent: KitOptionDto | string,
  mixins: readonly KitOptionDto[] = [],
  yamlSecrets: readonly string[] = [],
): TemplateCredentialDto[] {
  const merged: TemplateCredentialDto[] = [];
  const add = (
    creds: readonly {
      service: string;
      label?: string | null;
      description?: string;
      required?: boolean;
      env_var?: string | null;
      supports_oauth?: boolean;
    }[],
    sourceLabel: string,
    fromMixin: boolean,
  ) => {
    for (const cred of creds) {
      const existing = merged.find((item) => item.service === cred.service);
      if (existing) {
        existing.required = Boolean(existing.required || cred.required);
        existing.supports_oauth = Boolean(existing.supports_oauth || cred.supports_oauth);
        existing.from_mixin = Boolean(existing.from_mixin || fromMixin);
        if (!existing.label && cred.label) existing.label = cred.label;
        if (!existing.description && cred.description) existing.description = cred.description;
        if (!existing.env_var && cred.env_var) existing.env_var = cred.env_var;
        if (sourceLabel && !existing.sources?.includes(sourceLabel)) {
          existing.sources = [...(existing.sources ?? []), sourceLabel];
        }
      } else {
        merged.push({
          service: cred.service,
          label: cred.label ?? null,
          description: cred.description ?? "",
          required: Boolean(cred.required),
          env_var: cred.env_var ?? null,
          supports_oauth: Boolean(cred.supports_oauth),
          sources: sourceLabel ? [sourceLabel] : [],
          from_mixin: fromMixin,
          defined_in_template: yamlSecrets.includes(cred.service),
        });
      }
    }
  };
  if (typeof agent === "string") {
    add(BUILTIN_AGENT_CREDENTIALS[agent] ?? [], agent, false);
  } else {
    const creds =
      agent.credentials?.length
        ? agent.credentials
        : (BUILTIN_AGENT_CREDENTIALS[agent.name] ?? []);
    add(creds, agent.display_name || agent.name, false);
  }
  for (const mixin of mixins) {
    add(mixin.credentials ?? [], mixin.display_name || mixin.name, true);
  }
  return merged.sort((left, right) => {
    if (Boolean(left.required) !== Boolean(right.required)) return left.required ? -1 : 1;
    if (Boolean(left.from_mixin) !== Boolean(right.from_mixin)) return left.from_mixin ? -1 : 1;
    return 0;
  });
}

export const templatesResponse: SavedTemplateDto[] = [
  {
    id: "tpl-1",
    name: "Web app",
    path: "/home/user/.local/share/sandy/templates/web-app.yaml",
    agent: webAppAgent.name,
    workspace: "/home/user/projects/web",
    kit_version: 3,
    credentials: resolveFixtureCredentials(webAppAgent, webAppMixins),
    content: templateYaml({
      name: "Web app",
      agent: webAppAgent.name,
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
    agent: scratchAgent.name,
    workspace: "",
    kit_version: 3,
    credentials: resolveFixtureCredentials(scratchAgent, []),
    content: yamlFor("Scratch", scratchAgent.name, ""),
    mcp_servers: [],
  },
];

const templateDetails: Record<string, Omit<TemplateDetailsDto, "template">> = {
  "tpl-1": {
    agent: webAppAgent,
    mixins: webAppMixins,
    arguments: webAppArguments,
  },
  "tpl-2": {
    agent: scratchAgent,
    mixins: [],
    arguments: {},
  },
};

export const templateDetailsResponse = (template: SavedTemplateDto): TemplateDetailsDto => {
  const details = templateDetails[template.id] ?? {
    agent: scratchAgent,
    mixins: [],
    arguments: {},
  };
  return structuredClone({ template, ...details });
};

export const sandboxRows: SandboxInfoDto[] = [
  {
    name: "web",
    state: "running",
    agent: "claude",
    workspaces: ["/home/user/projects/web"],
  },
  {
    name: "experiments",
    state: "stopped",
    agent: "opencode",
    workspaces: [],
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

export const settingsResponse: SettingRecordDto[] = realSettingsResponse;

export const emptySecretsResponse: SecretListDto = {
  secrets: [],
  customSecrets: [],
  shadowedServices: [],
  envOnlyCount: 0,
};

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

export const localKitFolderFixture = "/home/user/kits/local-mixins";
export const localTemplateFileFixture = "/home/user/projects/local-app/sbxenv.yaml";

export const localTemplateFixture: SavedTemplateDto = {
  id: "tpl-local-1",
  name: "local-app",
  path: localTemplateFileFixture,
  source: "local_file",
  agent: "shell",
  workspace: "./app",
  workspace_clone: false,
  additional_workspaces: [{ path: "./docs", target: "/workspace/docs", read_only: true }],
  kit_version: null,
  content: [
    'schemaVersion: "1"',
    "name: local-app",
    "agent: shell",
    "workspace: ./app",
    "additionalWorkspaces:",
    "  - path: ./docs",
    "    target: /workspace/docs",
    "    readOnly: true",
    "kits:",
    "  - ./kits/local-tool",
    "",
  ].join("\n"),
  mcp_servers: [],
};

export function localProviderKits(provider: ProviderDto): KitOptionDto[] {
  const folder = provider.repository.trim().replace(/[\\/]+$/, "");
  const source = `${folder}/local-tool`;
  return [
    {
      id: `${provider.id}:${source}`,
      name: "local-tool",
      display_name: "Local Dev Tool",
      description: "Local mixin discovered from disk",
      source,
      schema_version: 3,
      kind: "mixin",
      provider_id: provider.id,
      required_agent: null,
      reference: null,
      arguments: [],
    },
  ];
}

export function catalogForProviders(providers: unknown): CatalogDto {
  if (!Array.isArray(providers)) return providerCatalog(null);
  const enabled = providers.filter(
    (provider): provider is ProviderDto =>
      !!provider && typeof provider === "object" && (provider as ProviderDto).enabled !== false,
  );
  const github = enabled.find((candidate) => candidate.kind === "github");
  const locals = enabled.filter((candidate) => candidate.kind === "local");
  const base = github
    ? providerCatalog(github.reference)
    : {
        kits: providerCatalog(null).kits.filter((kit) => kit.provider_id === "builtin"),
        warnings: [],
      };
  return {
    kits: [...locals.flatMap(localProviderKits), ...base.kits],
    warnings: [...base.warnings],
  };
}

export function applyTemplateYaml(existing: SavedTemplateDto, content: string): SavedTemplateDto {
  let parsed: unknown;
  try {
    parsed = parseYaml(content);
  } catch (error) {
    throw new Error(`${existing.path}: invalid environment YAML: ${String(error)}`);
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error(`${existing.path}: environment YAML must be a mapping`);
  }
  const doc = parsed as Record<string, unknown>;
  const schemaVersion = doc.schemaVersion;
  if (schemaVersion !== "1" && schemaVersion !== 1) {
    throw new Error(
      `${existing.path}: unsupported environment schemaVersion ${JSON.stringify(schemaVersion)}; expected "1"`,
    );
  }
  const agent = typeof doc.agent === "string" ? doc.agent.trim() : "";
  if (!agent) {
    throw new Error(`${existing.path}: environment file must declare an agent`);
  }
  const parts = existing.path.split(/[\\/]/);
  const directory = parts[parts.length - 2] ?? "environment";
  const name = typeof doc.name === "string" && doc.name.trim() ? doc.name.trim() : `${agent}-${directory}`;
  let workspace = "";
  let workspace_clone = false;
  if (typeof doc.workspace === "string") {
    workspace = doc.workspace;
  } else if (doc.workspace && typeof doc.workspace === "object" && !Array.isArray(doc.workspace)) {
    const ws = doc.workspace as Record<string, unknown>;
    workspace = typeof ws.path === "string" ? ws.path : "";
    workspace_clone = Boolean(ws.clone);
  }
  const additional_workspaces: WorkspaceMountDto[] = Array.isArray(doc.additionalWorkspaces)
    ? doc.additionalWorkspaces
        .filter((item): item is Record<string, unknown> => !!item && typeof item === "object")
        .map((item) => ({
          path: typeof item.path === "string" ? item.path : "",
          ...(typeof item.target === "string" && item.target ? { target: item.target } : {}),
          read_only: Boolean(item.readOnly),
        }))
        .filter((item) => item.path.length > 0)
    : [];
  const mcp_servers: string[] = [];
  const lifecycle = doc.lifecycle as Record<string, unknown> | undefined;
  const postCreate = Array.isArray(lifecycle?.postCreate) ? lifecycle.postCreate : [];
  for (const item of postCreate) {
    if (!item || typeof item !== "object") continue;
    const cmd = item as Record<string, unknown>;
    if (cmd.name !== "Load MCP server tools" || typeof cmd.command !== "string") continue;
    const match = /^sbx mcp load "([^"]+)" --sandbox "/.exec(cmd.command);
    if (match) mcp_servers.push(match[1]);
  }
  const kitMounts = doc.mounts && typeof doc.mounts === "object"
    ? Object.values(doc.mounts).filter((value): value is string => typeof value === "string")
    : [];
  const yamlSecrets = doc.secrets && typeof doc.secrets === "object" && !Array.isArray(doc.secrets)
    ? Object.keys(doc.secrets as Record<string, unknown>)
    : [];
  const wizardKeys = ["schemaVersion", "name", "agent", "workspace", "additionalWorkspaces", "kits", "lifecycle"];
  const original = parseYaml(existing.content) as Record<string, unknown>;
  const matchesKits = agent === existing.agent && JSON.stringify(doc.kits) === JSON.stringify(original.kits);
  return {
    ...existing,
    kit_version: matchesKits ? existing.kit_version : null,
    kit_mounts: kitMounts,
    credentials: matchesKits
      ? (existing.credentials ?? resolveFixtureCredentials(agent, [], yamlSecrets)).map((cred) => ({
          ...cred,
          defined_in_template: yamlSecrets.includes(cred.service),
        }))
      : resolveFixtureCredentials(agent, [], yamlSecrets),
    wizard_editable: matchesKits && !!doc.name && Object.keys(doc).every((key) => wizardKeys.includes(key))
      && postCreate.length === mcp_servers.length && (!workspace || /^(\/|[A-Za-z]:[\\/])/.test(workspace)),
    name,
    agent,
    workspace,
    workspace_clone,
    additional_workspaces,
    mcp_servers,
    content,
  };
}

// Only the checked-in fixture expressions are JS-compatible. Never compile patterns supplied through testing-mode overrides in the browser.
const fixturePatterns = new Map<string, RegExp>();
for (const kit of NIKCIO_PROVIDER_KITS) {
  for (const { pattern } of kit.arguments) {
    if (pattern) fixturePatterns.set(pattern, new RegExp(`^(?:${pattern})$`));
  }
}

export const defaultHandlers: Record<string, (args: Record<string, unknown>) => unknown> = {
  check_setup: () => setupCompleteResponse,
  sandboxes: () => sandboxRows,
  start_sandbox: () => "Started",
  stop_sandbox: () => "Stopped",
  restart_sandbox: () => "Restarted",
  open_terminal: () => {},
  open_vscode: () => {},
  connection_info: (args) => connectionInfoResponse(args.name as string),
  list_templates: () => templatesResponse,
  template_warnings: () => [],
  pick_local_template_file: () => localTemplateFileFixture,
  add_local_template: (args) => ({
    ...localTemplateFixture,
    path: typeof args.path === "string" ? args.path : localTemplateFileFixture,
  }),
  read_template_details: (args) => {
    const template =
      templatesResponse.find((candidate) => candidate.id === args.id) ?? templatesResponse[0];
    return templateDetailsResponse(template);
  },
  update_template_yaml: (args) => {
    const template =
      templatesResponse.find((candidate) => candidate.id === args.id) ?? templatesResponse[0];
    return applyTemplateYaml(template, typeof args.content === "string" ? args.content : "");
  },
  get_providers: () => providersResponse,
  save_providers: (args) => args.providers,
  pick_kit_folder: () => localKitFolderFixture,
  trusted_sources: () => [
    `github.com/${FIXTURE_REPOSITORY}`,
    `github.com/${FIXTURE_REPOSITORY}.git`,
  ],
  trust_source: (args) => `Trusted github.com/${String(args.repository)}`,
  provider_versions: (args) => {
    const provider = args.provider as ProviderDto | undefined;
    return provider?.kind === "local" ? [] : [...providerTags];
  },
  discover_kits: (args) => catalogForProviders(args.providers),
  check_kit_patterns: ({ checks }) =>
    (checks as [string, string][]).map(
      ([pattern, value]) => fixturePatterns.get(pattern)?.test(value) ?? true,
    ),
  list_settings: () => settingsResponse,
  list_secrets: () => structuredClone(emptySecretsResponse),
  get_preferences: () => ({ clipboard_tip_dismissed: false }),
  dismiss_clipboard_tip: () => ({ clipboard_tip_dismissed: true }),
  read_debug_log: () => debugLog,
  clear_debug_log: () => {},
  debug_log_dir: () => "/home/user/.local/share/sandy/logs",
};
