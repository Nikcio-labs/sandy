/** Stateful browser-mode handlers for the workflows backed by persisted data: templates, launches, settings, secrets, providers, MCP registrations, and the debug log. State lives for the lifetime of the mock, so a browser session behaves like a real one instead of resetting on every read. */

import { absolutePathCheck } from "../../common/lib/validation";
import type { ProviderDto } from "../../domain/ipc/catalog";
import type { SandboxInfoDto } from "../../domain/ipc/sandbox";
import type { SecretListDto, SecretRecordDto } from "../../domain/ipc/secrets";
import type { SettingRecordDto } from "../../domain/ipc/settings";
import type {
  LaunchProgressDto,
  SavedTemplateDto,
  SaveTemplateRequestDto,
  TemplateDetailsDto,
  UpdateTemplateRequestDto,
} from "../../domain/ipc/templates";
import {
  applyTemplateYaml,
  debugLog as initialDebugLog,
  localKitFolderFixture,
  localTemplateFileFixture,
  localTemplateFixture,
  providersResponse,
  resolveFixtureCredentials,
  settingsResponse,
  templateDetailsResponse,
  templatesResponse,
  templateYaml,
} from "../fixtures";
import { mcpHandlers } from "../mcp";
import type { TauriMock } from "../tauri-mock";

const copy = <T>(value: T): T => structuredClone(value);
const TEMPLATES_DIR = "/home/user/.local/share/sandy/templates";

type TemplateRequest = SaveTemplateRequestDto | UpdateTemplateRequestDto;

const templateRecord = (id: string, path: string, request: TemplateRequest): TemplateDetailsDto => {
  const template: SavedTemplateDto = {
    id,
    path,
    name: request.name,
    workspace: request.workspace ?? "",
    workspace_clone: Boolean(request.workspace_clone),
    additional_workspaces: request.additional_workspaces ?? [],
    agent: request.agent.name,
    kit_version: request.agent.schema_version,
    credentials: resolveFixtureCredentials(request.agent, request.mixins),
    content: templateYaml({
      name: request.name,
      agent: request.agent.name,
      // Built-in shortcuts are named in `agent:` alone and have no kit line.
      agentKit:
        request.agent.provider_id === "builtin" &&
        request.agent.source === request.agent.name &&
        request.agent.schema_version === 3 &&
        request.agent.kind === "workload"
          ? undefined
          : request.agent,
      workspace: request.workspace ?? "",
      workspaceClone: Boolean(request.workspace_clone),
      additionalWorkspaces: request.additional_workspaces ?? [],
      mixins: request.mixins,
      arguments: request.arguments,
      mcpServers: request.mcp_servers,
    }),
    mcp_servers: [...(request.mcp_servers ?? [])],
  };
  return copy({
    template,
    agent: request.agent,
    mixins: request.mixins,
    arguments: request.arguments,
  });
};

const resetToDefault = (setting: SettingRecordDto): SettingRecordDto => {
  const next = copy(setting);
  next.source = "default";
  delete next.error;
  if (next.default === undefined) delete next.value;
  else next.value = copy(next.default);
  return next;
};

export function workflowHandlers(
  mock: TauriMock,
  sandboxes: {
    find(name: string): SandboxInfoDto | undefined;
    add(row: SandboxInfoDto): void;
  },
): void {
  const mcp = mcpHandlers(mock, (name) => sandboxes.find(name)?.state);
  const templates = new Map<string, TemplateDetailsDto>(
    templatesResponse.map((template) => [template.id, copy(templateDetailsResponse(template))]),
  );
  let nextTemplateId = templatesResponse.length + 1;
  let providers = copy(providersResponse);
  const settings = new Map<string, SettingRecordDto>(
    settingsResponse.map((setting) => [setting.key, copy(setting)]),
  );
  const secrets: SecretListDto = {
    secrets: [
      {
        scope: "global",
        scopeKind: "global",
        type: "service",
        name: "mcp:verify-7cedf256:header-context7_api_key:endpoint",
        secret: "(stored)",
      },
    ],
    customSecrets: [],
    shadowedServices: [],
    envOnlyCount: 0,
  };
  let debugLog = initialDebugLog;
  let preferences = { clipboard_tip_dismissed: false };

  mock.handle("get_preferences", () => copy(preferences));

  mock.handle("dismiss_clipboard_tip", () => {
    preferences = { ...preferences, clipboard_tip_dismissed: true };
    return copy(preferences);
  });

  mock.handle("save_template", (args) => {
    const request = args.request as SaveTemplateRequestDto;
    const customPath = request.save_path?.trim();
    if (customPath && absolutePathCheck(customPath, "template file") !== null) {
      throw new Error("Choose an absolute template file path");
    }
    const id = `tpl-${nextTemplateId++}`;
    const path = customPath || `${TEMPLATES_DIR}/${id}.yaml`;
    if ([...templates.values()].some(({ template }) => template.path === path)) {
      throw new Error(`A template already exists at ${path}.`);
    }
    const record = templateRecord(id, path, request);
    templates.set(id, record);
    return copy(record.template);
  });

  mock.handle("pick_local_template_file", () => localTemplateFileFixture);

  mock.handle("add_local_template", (args) => {
    const path = typeof args.path === "string" ? args.path.trim() : "";
    if (!path) throw new Error("Choose an absolute path to a local environment file");
    if ([...templates.values()].some(({ template }) => template.path === path)) {
      throw new Error(`Environment file ${path} is already in your templates library`);
    }
    const id = `tpl-${nextTemplateId++}`;
    const template: SavedTemplateDto = {
      ...copy(localTemplateFixture),
      id,
      path,
    };
    templates.set(id, {
      ...copy(templateDetailsResponse(templatesResponse[1])),
      template,
    });
    return copy(template);
  });

  mock.handle("list_templates", () =>
    copy([...templates.values()].map((record) => record.template)),
  );

  mock.handle("read_template_details", (args) => {
    const record = templates.get(args.id as string);
    if (!record) throw new Error(`Unknown saved template: ${String(args.id)}`);
    if (record.template.source === "local_file") {
      throw new Error(
        "Linked local environment files cannot be edited in Sandy; edit the file directly on disk",
      );
    }
    return copy(record);
  });

  mock.handle("update_template", (args) => {
    const id = args.id as string;
    const existing = templates.get(id);
    if (!existing) throw new Error(`Unknown saved template: ${id}`);
    if (existing.template.source === "local_file") {
      throw new Error(
        "Linked local environment files cannot be edited in Sandy; edit the file directly on disk",
      );
    }
    const request = args.request as UpdateTemplateRequestDto;
    const record = templateRecord(id, existing.template.path, request);
    templates.set(id, record);
    return copy(record.template);
  });

  mock.handle("update_template_yaml", (args) => {
    const id = args.id as string;
    const existing = templates.get(id);
    if (!existing) throw new Error(`Unknown saved template: ${id}`);
    if (args.expectedContent !== existing.template.content) {
      throw new Error("The template changed on disk. Reload before saving.");
    }
    const content = typeof args.content === "string" ? args.content : "";
    const updatedTemplate = applyTemplateYaml(existing.template, content);
    templates.set(id, { ...existing, template: updatedTemplate });
    return copy(updatedTemplate);
  });

  mock.handle("delete_template", (args) => {
    templates.delete(args.id as string);
  });

  mock.handle("launch_template", (args) => {
    const saved = templates.get(args.id as string);
    if (!saved) throw new Error(`Unknown saved template: ${String(args.id)}`);
    const name = (args.name as string | undefined) || saved.template.name;
    const workspace = (args.workspace as string | undefined) ?? saved.template.workspace;
    const channel = args.onProgress as
      | { onmessage?: (progress: LaunchProgressDto) => void }
      | undefined;
    const report = (progress: LaunchProgressDto) => channel?.onmessage?.(progress);
    const existing = sandboxes.find(name);
    if (existing) {
      report({ kind: "starting" });
      report({ kind: "output", text: `Starting existing sandbox ${name}…` });
    } else {
      report({ kind: "preparing" });
      report({ kind: "creating" });
      report({ kind: "output", text: `Pulling sandbox image for ${name}…` });
      report({ kind: "output", text: `Creating sandbox ${name} from the saved template…` });
      report({ kind: "starting" });
      report({ kind: "output", text: `Starting sandbox ${name}…` });
    }
    sandboxes.add(
      existing
        ? { ...existing, state: "running" }
        : {
            name,
            state: "running",
            agent: saved.template.agent,
            workspaces: workspace ? [workspace] : [],
          },
    );
    // A resume keeps the sandbox's existing gateway attachments. Only a new sandbox starts with the registrations recorded on its template.
    if (!existing && saved.template.mcp_servers !== undefined) {
      mcp.attach(name, saved.template.mcp_servers);
    }
    report({ kind: "ready" });
    return {
      resumed: Boolean(existing),
      summary: existing
        ? `Started existing sandbox ${name} in the background.`
        : `Created and started sandbox ${name} in the background.`,
    };
  });

  mock.handle("list_settings", () => copy([...settings.values()]));

  mock.handle("set_setting", (args) => {
    const key = args.key as string;
    const record = settings.get(key);
    if (!record) throw new Error(`Unknown setting: ${key}`);
    const value: unknown = JSON.parse(args.valueJson as string);
    const next = { ...record, value, source: "override" };
    delete next.error;
    settings.set(key, next);
    return `Set ${key}`;
  });

  mock.handle("unset_setting", (args) => {
    const key = args.key as string;
    const record = settings.get(key);
    if (!record) throw new Error(`Unknown setting: ${key}`);
    settings.set(key, resetToDefault(record));
    return `Unset ${key}`;
  });

  mock.handle("list_secrets", () => copy(secrets));

  mock.handle("set_secret", (args) => {
    const type = args.secretType as string;
    if (type !== "service") {
      throw new Error("Registry credentials are read-only in Sandy.");
    }
    const scope = args.scope as string;
    const record: SecretRecordDto = {
      scope,
      scopeKind: scope === "global" ? "global" : scope === "host-only" ? "hostOnly" : "sandbox",
      type,
      name: args.name as string,
      secret: "(stored)",
    };
    const index = secrets.secrets.findIndex(
      (secret) =>
        secret.scope === record.scope &&
        secret.type === record.type &&
        secret.name === record.name,
    );
    if (index === -1) secrets.secrets.push(record);
    else secrets.secrets[index] = record;
    return `Stored ${record.name}`;
  });

  mock.handle("remove_secret", (args) => {
    if (args.secretType !== "service") {
      throw new Error("Registry credentials are read-only in Sandy.");
    }
    const scope = args.scope as string;
    const name = args.name as string;
    secrets.secrets = secrets.secrets.filter(
      (secret) =>
        secret.scope !== scope || secret.type !== "service" || secret.name !== name,
    );
    return `Removed ${name}`;
  });

  mock.handle("get_providers", () => copy(providers));

  mock.handle("save_providers", (args) => {
    providers = copy(args.providers as ProviderDto[]);
    return copy(providers);
  });

  mock.handle("pick_workspace", () => templatesResponse[0].workspace);

  mock.handle("pick_template_path", () => `${TEMPLATES_DIR}/custom.yaml`);

  mock.handle("pick_kit_folder", () => localKitFolderFixture);

  mock.handle("read_debug_log", () => debugLog);

  mock.handle("clear_debug_log", () => {
    debugLog = "";
  });
}
