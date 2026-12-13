import {
  toKitArguments,
  toKitOption,
  toKitOptionDto,
  type KitArguments,
  type KitOption,
} from "./catalog";
import * as templatesIpc from "./ipc/templates";
import type {
  LaunchOutcomeDto,
  LaunchProgressDto,
  LaunchTemplateRequestDto,
  SaveTemplateRequestDto,
  SavedTemplateDto,
  TemplateDetailsDto,
  TemplateSourceDto,
  UpdateTemplateRequestDto,
  WorkspaceMountDto,
} from "./ipc/templates";

export type TemplateSource = TemplateSourceDto;

export interface AdditionalWorkspace {
  path: string;
  /** Optional absolute POSIX path inside the sandbox; empty uses the host path. */
  target: string;
  readOnly: boolean;
}

export interface LaunchTemplateRequest {
  id: string;
  name?: string;
  /**
   * Primary workspace override. Omitted uses the template's own mounts;
   * empty requests a mountless launch that also drops additional workspaces;
   * a path replaces the primary workspace and keeps the additional ones. Only a
   * template with a primary workspace accepts a path: a mountless template has
   * no mount to redirect, and the backend refuses the request rather than
   * launching without the folder.
   */
  workspace?: string;
}

/** What the CLI did for a launch; its verdict, not the UI's pre-check. */
export interface LaunchOutcome {
  /** The CLI resumed an existing sandbox, which kept its recorded configuration. */
  resumed: boolean;
  /** The CLI's summary sentence, followed by the command output it captured. */
  message: string;
}

/** The CLI's one-line summary, without the command output appended to it. */
export const launchSummary = (outcome: LaunchOutcome) =>
  outcome.message.split("\n")[0]?.trim() ?? "";

/** Phases and console lines reported while a template launch runs. */
export type LaunchProgress =
  | { kind: "preparing" }
  | { kind: "authorizing" }
  | { kind: "creating" }
  | { kind: "starting" }
  | { kind: "ready" }
  | { kind: "output"; text: string };

export interface SaveTemplateRequest {
  name: string;
  /** Empty for a mountless sandbox, isolated from the host file system. */
  workspace: string;
  workspaceClone?: boolean;
  additionalWorkspaces?: AdditionalWorkspace[];
  agent: KitOption;
  mixins: KitOption[];
  arguments: KitArguments;
  /** Host MCP registrations to attach when a new sandbox launches from this template. */
  mcpServers?: string[];
  savePath?: string;
}

export interface SavedTemplate {
  id: string;
  name: string;
  path: string;
  source?: TemplateSource;
  agent: string;
  /** Empty for mountless templates: the sandbox has no host workspace. */
  workspace: string;
  workspaceClone: boolean;
  additionalWorkspaces: AdditionalWorkspace[];
  kitVersion: number | null;
  wizardEditable?: boolean;
  kitMounts?: string[];
  content: string;
  /** Host MCP registrations recorded at save time; absent on older libraries. */
  mcpServers?: string[];
}

export interface UpdateTemplateRequest {
  name: string;
  /** Empty for a mountless sandbox, isolated from the host file system. */
  workspace: string;
  workspaceClone?: boolean;
  additionalWorkspaces?: AdditionalWorkspace[];
  agent: KitOption;
  mixins: KitOption[];
  arguments: KitArguments;
  /** Host MCP registrations to attach when a new sandbox launches from this template. */
  mcpServers?: string[];
}

/** A template plus the kit metadata and arguments recorded at save time. */
export interface TemplateDetails {
  template: SavedTemplate;
  agent: KitOption;
  mixins: KitOption[];
  arguments: KitArguments;
}

const requiredKitOption = (dto: Parameters<typeof toKitOption>[0], context: string): KitOption => {
  const kit = toKitOption(dto);
  if (!kit) throw new Error(`The saved template contains invalid kit metadata (${context}).`);
  return kit;
};

const toAdditionalWorkspace = (dto: WorkspaceMountDto): AdditionalWorkspace => ({
  path: dto.path,
  target: dto.target ?? "",
  readOnly: Boolean(dto.read_only),
});

const toWorkspaceMountDto = (mount: AdditionalWorkspace): WorkspaceMountDto => ({
  path: mount.path,
  ...(mount.target ? { target: mount.target } : {}),
  read_only: mount.readOnly,
});

export function toSavedTemplate(dto: SavedTemplateDto): SavedTemplate {
  return {
    id: dto.id,
    name: dto.name,
    path: dto.path,
    source: dto.source === "local_file" ? "local_file" : "managed",
    agent: dto.agent,
    workspace: dto.workspace,
    workspaceClone: Boolean(dto.workspace_clone),
    additionalWorkspaces: (dto.additional_workspaces ?? []).map(toAdditionalWorkspace),
    kitVersion: typeof dto.kit_version === "number" ? dto.kit_version : null,
    wizardEditable: dto.wizard_editable,
    kitMounts: dto.kit_mounts?.slice(),
    content: dto.content,
    ...(dto.mcp_servers !== undefined ? { mcpServers: [...dto.mcp_servers] } : {}),
  };
}

export function toTemplateDetails(dto: TemplateDetailsDto): TemplateDetails {
  return {
    template: toSavedTemplate(dto.template),
    agent: requiredKitOption(dto.agent, "agent"),
    mixins: dto.mixins.map((mixin, index) => requiredKitOption(mixin, `mixin ${index + 1}`)),
    arguments: toKitArguments(dto.arguments),
  };
}

export function toSaveTemplateRequestDto(request: SaveTemplateRequest): SaveTemplateRequestDto {
  return {
    name: request.name,
    workspace: request.workspace,
    ...(request.workspaceClone ? { workspace_clone: true } : {}),
    ...(request.additionalWorkspaces?.length
      ? { additional_workspaces: request.additionalWorkspaces.map(toWorkspaceMountDto) }
      : {}),
    agent: toKitOptionDto(request.agent),
    mixins: request.mixins.map(toKitOptionDto),
    arguments: toKitArguments(request.arguments),
    ...(request.mcpServers !== undefined ? { mcp_servers: [...request.mcpServers] } : {}),
    ...(request.savePath !== undefined ? { save_path: request.savePath } : {}),
  };
}

export function toUpdateTemplateRequestDto(
  request: UpdateTemplateRequest,
): UpdateTemplateRequestDto {
  return {
    name: request.name,
    workspace: request.workspace,
    ...(request.workspaceClone ? { workspace_clone: true } : {}),
    ...(request.additionalWorkspaces?.length
      ? { additional_workspaces: request.additionalWorkspaces.map(toWorkspaceMountDto) }
      : {}),
    agent: toKitOptionDto(request.agent),
    mixins: request.mixins.map(toKitOptionDto),
    arguments: toKitArguments(request.arguments),
    ...(request.mcpServers !== undefined ? { mcp_servers: [...request.mcpServers] } : {}),
  };
}

const toLaunchTemplateRequestDto = (request: LaunchTemplateRequest): LaunchTemplateRequestDto => ({
  id: request.id,
  ...(request.name !== undefined ? { name: request.name } : {}),
  ...(request.workspace !== undefined ? { workspace: request.workspace } : {}),
});

export function toLaunchProgress(dto: LaunchProgressDto): LaunchProgress {
  return dto.kind === "output" ? { kind: "output", text: dto.text } : { kind: dto.kind };
}

export const toLaunchOutcome = (dto: LaunchOutcomeDto): LaunchOutcome => ({
  resumed: dto.resumed,
  message: dto.message,
});

export async function checkKitPatterns(checks: { pattern: string; value: string }[]) {
  const results = await templatesIpc.checkKitPatterns(
    checks.map(({ pattern, value }) => [pattern, value]),
  );
  if (results.length !== checks.length || !results.every((result) => typeof result === "boolean")) {
    throw new Error("Incomplete kit pattern check.");
  }
  return results;
}

export const saveTemplate = async (request: SaveTemplateRequest) =>
  toSavedTemplate(await templatesIpc.saveTemplate(toSaveTemplateRequestDto(request)));
export const addLocalTemplate = async (path: string) =>
  toSavedTemplate(await templatesIpc.addLocalTemplate(path));
export const listTemplates = async () => (await templatesIpc.listTemplates()).map(toSavedTemplate);
export const readTemplateDetails = async (id: string) =>
  toTemplateDetails(await templatesIpc.readTemplateDetails(id));
export const updateTemplate = async (id: string, request: UpdateTemplateRequest) =>
  toSavedTemplate(await templatesIpc.updateTemplate(id, toUpdateTemplateRequestDto(request)));
export const updateTemplateYaml = async (template: SavedTemplate, content: string) =>
  toSavedTemplate(await templatesIpc.updateTemplateYaml(template.id, content, template.content));
export const launchTemplate = async (
  request: LaunchTemplateRequest,
  onProgress?: (progress: LaunchProgress) => void,
): Promise<LaunchOutcome> =>
  toLaunchOutcome(
    await templatesIpc.launchTemplate(toLaunchTemplateRequestDto(request), (progress) =>
      onProgress?.(toLaunchProgress(progress)),
    ),
  );

export { pickLocalTemplateFile, templateWarnings, deleteTemplate } from "./ipc/templates";
