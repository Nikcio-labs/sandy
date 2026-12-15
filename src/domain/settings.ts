import { shareInFlight } from "./inFlight";
import * as settingsIpc from "./ipc/settings";
import type { SettingRecordDto } from "./ipc/settings";

/**
 * `value`/`default` are raw JSON values; `error` marks a setting the CLI
 * could not read (e.g. an administrator-managed key) — the value is
 * unknown, not false or empty.
 */
export interface SettingRecord {
  key: string;
  type: string;
  description: string;
  default?: unknown;
  value?: unknown;
  source: string;
  environmentVariable?: string;
  requiresRestart?: boolean;
  options?: string[];
  error?: string;
}

export function toSettingRecord(dto: SettingRecordDto): SettingRecord {
  return {
    key: dto.key,
    type: dto.type,
    description: dto.description,
    source: dto.source,
    ...(dto.default !== undefined ? { default: dto.default } : {}),
    ...(dto.value !== undefined ? { value: dto.value } : {}),
    ...(dto.envVar !== undefined ? { environmentVariable: dto.envVar } : {}),
    ...(dto.requiresRestart !== undefined ? { requiresRestart: dto.requiresRestart } : {}),
    ...(dto.options !== undefined ? { options: [...dto.options] } : {}),
    ...(dto.error !== undefined ? { error: dto.error } : {}),
  };
}

/**
 * The unshared read. A post-write re-read must observe the write, so it cannot
 * join a read that started before it; the pane also drops any response a newer
 * read superseded.
 */
export const readSettings = async (): Promise<SettingRecord[]> =>
  (await settingsIpc.listSettings()).map(toSettingRecord);

// Mount and manual refreshes dedupe onto one CLI run: StrictMode double mounts
// must not read the whole settings list twice.
export const listSettings = shareInFlight(readSettings);
/** Set a user override; the CLI parses the raw JSON value by setting type. */
export const setSetting = (key: string, value: unknown) => settingsIpc.setSetting(key, value);
/** Remove a user override; the setting evaluates from env/default again. */
export const unsetSetting = (key: string) => settingsIpc.unsetSetting(key);
/** The sandbox's `kit.allowedSources` trust list, read live from the CLI. */
export const trustedSources = () => settingsIpc.trustedSources();
/** Add a GitHub repository to the trust list; existing entries are preserved. */
export const trustSource = (repository: string) => settingsIpc.trustSource(repository);
