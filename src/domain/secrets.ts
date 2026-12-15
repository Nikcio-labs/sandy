import { shareInFlight } from "./inFlight";
import * as secretsIpc from "./ipc/secrets";
import type { SecretListDto, SecretRecordDto } from "./ipc/secrets";

/** Where the CLI scopes a secret; `hostOnly` is registry-only. */
export type SecretScopeKind = "global" | "hostOnly" | "sandbox";

/**
 * The one CLI `type` the service-secret command form can address. Every other
 * type has its own flags (`--registry` and friends) that the pane does not
 * offer, so those rows are read-only rather than silently mutated.
 */
export const SERVICE_SECRET_TYPE = "service";

/**
 * One row from `sbx secret ls --json`: a service secret or a registry pull
 * credential. The stored value itself is never readable.
 */
export interface SecretRecord {
  scope: string;
  scopeKind: SecretScopeKind;
  type: string;
  name: string;
  preview: string;
}

/**
 * Whether Sandy can replace or remove this row. `host-only` is a registry
 * scope that the CLI would otherwise read as a sandbox name, and registry
 * credentials need flags the service-secret form does not send.
 */
export const canManageSecret = (secret: SecretRecord) =>
  secret.type === SERVICE_SECRET_TYPE && secret.scopeKind !== "hostOnly";

export interface CustomSecret {
  scope: string;
  environmentVariable: string | null;
  placeholder: string | null;
  targets: string[];
}

export interface SecretList {
  secrets: SecretRecord[];
  customSecrets: CustomSecret[];
  shadowedServices: string[];
  envOnlyCount: number;
}

const toSecretRecord = (dto: SecretRecordDto): SecretRecord => ({
  scope: dto.scope,
  scopeKind: dto.scopeKind,
  type: dto.type,
  name: dto.name,
  preview: dto.secret,
});

export function toSecretList(dto: SecretListDto): SecretList {
  return {
    secrets: dto.secrets.map(toSecretRecord),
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
 * Store a new value for one service secret. The backend pipes it to the CLI
 * over stdin, so the value never appears in argv or the diagnostic log.
 * Registry credentials are read-only here and must use their own CLI flags.
 */
export const setSecret = (type: string, scope: string, name: string, value: string) =>
  secretsIpc.setSecret(type, scope, name, value);

/** Remove one service secret from its scope; the CLI keeps no history. */
export const removeSecret = (type: string, scope: string, name: string) =>
  secretsIpc.removeSecret(type, scope, name);
