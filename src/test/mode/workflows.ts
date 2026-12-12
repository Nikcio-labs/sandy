/**
 * Stateful browser-mode handlers for the workflows backed by persisted data:
 * templates, launches, settings, secrets, providers, and the debug log. State
 * lives for the lifetime of the mock, so a browser session behaves like a real
 * one instead of resetting on every read.
 */

import type { ProviderDto } from "../../domain/ipc/catalog";
import type { SandboxInfoDto } from "../../domain/ipc/sandbox";
import type { SecretListDto, ServiceSecretRecordDto } from "../../domain/ipc/secrets";
import type { SettingRecordDto } from "../../domain/ipc/settings";
import type {
  LaunchProgressDto,
  SavedTemplateDto,
  SaveTemplateRequestDto,
  TemplateDetailsDto,
  UpdateTemplateRequestDto,
} from "../../domain/ipc/templates";
import {
  debugLog as initialDebugLog,
  providersResponse,
  settingsResponse,
  templateDetailsResponse,
  templatesResponse,
  templateYaml,
} from "../fixtures";
import type { TauriMock } from "../tauri-mock";

const copy = <T>(value: T): T => structuredClone(value);
const TEMPLATES_DIR = "/home/user/.local/share/sandy/templates";

type TemplateRequest = SaveTemplateRequestDto | UpdateTemplateRequestDto;

const templateRecord = (
  id: string,
  path: string,
  request: TemplateRequest,
  custom = false,
): TemplateDetailsDto => {
  const template: SavedTemplateDto = {
    id,
    path,
    name: request.name,
    workspace: request.workspace ?? "",
    agent: request.agent.name,
    kit_version: request.agent.schema_version,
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
      mixins: request.mixins,
      arguments: request.arguments,
    }),
    custom,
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
  const templates = new Map<string, TemplateDetailsDto>(
    templatesResponse.map((template) => [template.id, copy(templateDetailsResponse(template))]),
  );
  let nextTemplateId = templatesResponse.length + 1;
  let providers = copy(providersResponse);
  const settings = new Map<string, SettingRecordDto>(
    settingsResponse.map((setting) => [setting.key, copy(setting)]),
  );
  const secrets: SecretListDto = {
    secrets: [],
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
    const id = `tpl-${nextTemplateId++}`;
    const path = request.save_path?.trim() || `${TEMPLATES_DIR}/${id}.yaml`;
    if ([...templates.values()].some(({ template }) => template.path === path)) {
      throw new Error(`A template already exists at ${path}.`);
    }
    const record = templateRecord(id, path, request, Boolean(request.save_path?.trim()));
    templates.set(id, record);
    return copy(record.template);
  });

  mock.handle("list_templates", () =>
    copy([...templates.values()].map((record) => record.template)),
  );

  mock.handle("read_template_details", (args) => {
    const record = templates.get(args.id as string);
    if (!record) throw new Error(`Unknown saved template: ${String(args.id)}`);
    return copy(record);
  });

  mock.handle("update_template", (args) => {
    const id = args.id as string;
    const existing = templates.get(id);
    if (!existing) throw new Error(`Unknown saved template: ${id}`);
    const request = args.request as UpdateTemplateRequestDto;
    if (existing.template.custom && !request.confirm_path) {
      throw new Error("Locate this template file to confirm its location before editing it");
    }
    const record = templateRecord(
      id,
      existing.template.path,
      request,
      existing.template.custom,
    );
    templates.set(id, record);
    return copy(record.template);
  });

  mock.handle("delete_template", (args) => {
    const id = args.id as string;
    const existing = templates.get(id);
    if (existing?.template.custom && !args.confirmPath) {
      throw new Error("Locate this template file to confirm its location before deleting it");
    }
    templates.delete(id);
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
        : { name, state: "running", agent: saved.template.agent, workspace },
    );
    report({ kind: "ready" });
    return existing
      ? `Started existing sandbox ${name} in the background.`
      : `Created and started sandbox ${name} in the background.`;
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
    const record: ServiceSecretRecordDto = {
      scope: args.scope as string,
      type: "service",
      name: args.name as string,
      secret: "(stored)",
    };
    const index = secrets.secrets.findIndex(
      (secret) => secret.scope === record.scope && secret.name === record.name,
    );
    if (index === -1) secrets.secrets.push(record);
    else secrets.secrets[index] = record;
    return `Stored ${record.name}`;
  });

  mock.handle("remove_secret", (args) => {
    const scope = args.scope as string;
    const name = args.name as string;
    secrets.secrets = secrets.secrets.filter(
      (secret) => secret.scope !== scope || secret.name !== name,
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

  mock.handle("pick_existing_template_path", (args) => {
    const current = args.current as string | undefined;
    return current ?? `${TEMPLATES_DIR}/custom.yaml`;
  });

  mock.handle("read_debug_log", () => debugLog);

  mock.handle("clear_debug_log", () => {
    debugLog = "";
  });
}
