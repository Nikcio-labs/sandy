import { invoke } from "./transport";

export interface SettingRecordDto {
  key: string;
  type: string;
  description: string;
  default?: unknown;
  value?: unknown;
  source: string;
  envVar?: string;
  requiresRestart?: boolean;
  options?: string[];
  error?: string;
}

export const listSettings = () => invoke<SettingRecordDto[]>("list_settings");
export const setSetting = (key: string, value: unknown) =>
  invoke<string>("set_setting", { key, valueJson: JSON.stringify(value) });
export const unsetSetting = (key: string) => invoke<string>("unset_setting", { key });
export const trustedSources = () => invoke<string[]>("trusted_sources");
export const trustSource = (repository: string) =>
  invoke<string>("trust_source", { repository });

export const readDebugLog = () => invoke<string>("read_debug_log");
export const clearDebugLog = () => invoke<void>("clear_debug_log");
export const debugLogDir = () => invoke<string>("debug_log_dir");
