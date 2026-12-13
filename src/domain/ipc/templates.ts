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

export interface SavedTemplateDto {
  id: string;
  name: string;
  path: string;
  agent: string;
  workspace: string;
  workspace_clone?: boolean;
  additional_workspaces?: WorkspaceMountDto[];
  kit_version: number;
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

export const saveTemplate = (request: SaveTemplateRequestDto) =>
  invoke<SavedTemplateDto>("save_template", { request });
export const listTemplates = () => invoke<SavedTemplateDto[]>("list_templates");
export const templateWarnings = () => invoke<string[]>("template_warnings");
export const readTemplateDetails = (id: string) =>
  invoke<TemplateDetailsDto>("read_template_details", { id });
export const updateTemplate = (id: string, request: UpdateTemplateRequestDto) =>
  invoke<SavedTemplateDto>("update_template", { id, request });
export const deleteTemplate = (id: string) => invoke<void>("delete_template", { id });

export const launchTemplate = (
  request: LaunchTemplateRequestDto,
  onProgress: (progress: LaunchProgressDto) => void,
) => {
  const channel = new Channel<LaunchProgressDto>();
  channel.onmessage = onProgress;
  return invoke<string>("launch_template", { ...request, onProgress: channel });
};
