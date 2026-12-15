import { shareInFlight } from "./inFlight";
import * as secretsIpc from "./ipc/secrets";
import type { SecretListDto, ServiceSecretRecordDto } from "./ipc/secrets";

/** The stored value itself is never readable. */
export interface ServiceSecretRecord {
  scope: string;
  type: string;
  name: string;
  preview: string;
}

export interface CustomSecret {
  scope: string;
  environmentVariable: string | null;
  placeholder: string | null;
  targets: string[];
}

export interface SecretList {
  secrets: ServiceSecretRecord[];
  customSecrets: CustomSecret[];
  shadowedServices: string[];
  envOnlyCount: number;
}

const toServiceSecretRecord = (dto: ServiceSecretRecordDto): ServiceSecretRecord => ({
  scope: dto.scope,
  type: dto.type,
  name: dto.name,
  preview: dto.secret,
});

export function toSecretList(dto: SecretListDto): SecretList {
  return {
    secrets: dto.secrets.map(toServiceSecretRecord),
    customSecrets: dto.customSecrets.map((entry) => ({
      scope: entry.scope || "global",
      environmentVariable: entry.environmentVariable,
      placeholder: entry.placeholder,
      targets: [...entry.targets],
    })),
    shadowedServices: [...dto.shadowedServices],
    envOnlyCount: dto.envOnlyCount,
  };
}

/**
 * The unshared read. A post-write re-read must observe the write, so it cannot
 * join a read that started before it; the pane also drops any response a newer
 * read superseded.
 */
export const readSecrets = async (): Promise<SecretList> =>
  toSecretList(await secretsIpc.listSecrets());

// Mount and manual refreshes dedupe onto one CLI run: StrictMode double mounts
// must not read the whole secret list twice.
export const listSecrets = shareInFlight(readSecrets);

/**
 * Store a new value for one secret. The backend pipes it to the CLI over
 * stdin, so the value never appears in argv or the diagnostic log.
 */
export const setSecret = (scope: string, name: string, value: string) =>
  secretsIpc.setSecret(scope, name, value);

/** Remove one secret from its scope; the CLI keeps no history. */
export const removeSecret = (scope: string, name: string) => secretsIpc.removeSecret(scope, name);
