import { Channel, invoke } from "./transport";
import type { KitArgumentsDto, KitOptionDto } from "./catalog";

export interface WorkspaceMountDto {
  path: string;
  target?: string | null;
  read_only?: boolean;
}

export interface SaveTemplateRequestDto {
  name: string;
  workspace: string;
  workspace_clone?: boolean;
  additional_workspaces?: WorkspaceMountDto[];
  agent: KitOptionDto;
  mixins: KitOptionDto[];
  arguments: KitArgumentsDto;
  mcp_servers?: string[];
  save_path?: string;
}

export type TemplateSourceDto = "managed" | "local_file";

export interface TemplateCredentialDto {
  service: string;
  label?: string | null;
  description?: string;
  required?: boolean;
  env_var?: string | null;
  supports_oauth?: boolean;
  sources?: string[];
  from_mixin?: boolean;
  defined_in_template?: boolean;
}

export interface SavedTemplateDto {
  id: string;
  name: string;
  path: string;
  source?: TemplateSourceDto;
  agent: string;
  workspace: string;
  workspace_clone?: boolean;
  additional_workspaces?: WorkspaceMountDto[];
  kit_version?: number | null;
  wizard_editable?: boolean;
  kit_mounts?: string[];
  credentials?: TemplateCredentialDto[];
  content: string;
  mcp_servers?: string[];
}

export interface UpdateTemplateRequestDto {
  name: string;
  workspace: string;
  workspace_clone?: boolean;
  additional_workspaces?: WorkspaceMountDto[];
  agent: KitOptionDto;
  mixins: KitOptionDto[];
  arguments: KitArgumentsDto;
  mcp_servers?: string[];
}

export interface TemplateDetailsDto {
  template: SavedTemplateDto;
  agent: KitOptionDto;
  mixins: KitOptionDto[];
  arguments: KitArgumentsDto;
}

/** Phases and console lines reported while a template launch runs. */
export type LaunchProgressDto =
  | { kind: "preparing" }
  | { kind: "authorizing" }
  | { kind: "creating" }
  | { kind: "starting" }
  | { kind: "ready" }
  | { kind: "output"; text: string };

export interface LaunchTemplateRequestDto {
  id: string;
  name?: string;
  workspace?: string;
}

export interface LaunchOutcomeDto {
  resumed: boolean;
  summary: string;
}

export const checkKitPatterns = (checks: [pattern: string, value: string][]) =>
  invoke<boolean[]>("check_kit_patterns", { checks });
export const saveTemplate = (request: SaveTemplateRequestDto) =>
  invoke<SavedTemplateDto>("save_template", { request });
export const pickLocalTemplateFile = () => invoke<string | null>("pick_local_template_file");
export const addLocalTemplate = (path: string) =>
  invoke<SavedTemplateDto>("add_local_template", { path });
export const listTemplates = () => invoke<SavedTemplateDto[]>("list_templates");
export const templateWarnings = () => invoke<string[]>("template_warnings");
export const readTemplateDetails = (id: string) =>
  invoke<TemplateDetailsDto>("read_template_details", { id });
export const updateTemplate = (id: string, request: UpdateTemplateRequestDto) =>
  invoke<SavedTemplateDto>("update_template", { id, request });
export const updateTemplateYaml = (id: string, content: string, expectedContent: string) =>
  invoke<SavedTemplateDto>("update_template_yaml", { id, content, expectedContent });
export const deleteTemplate = (id: string) => invoke<void>("delete_template", { id });

export const launchTemplate = (
  request: LaunchTemplateRequestDto,
  onProgress: (progress: LaunchProgressDto) => void,
) => {
  const channel = new Channel<LaunchProgressDto>();
  channel.onmessage = onProgress;
  return invoke<LaunchOutcomeDto>("launch_template", { ...request, onProgress: channel });
};
