import { shareInFlight } from "./inFlight";
import * as sandboxIpc from "./ipc/sandbox";
import type {
  CheckExplanationDto,
  ConnectionInfoDto,
  SandboxInfoDto,
  SetupStatusDto,
} from "./ipc/sandbox";

/** The CLI's own explanation of a diagnose check's verdict. */
export interface CheckExplanation {
  message: string;
  detail?: string | null;
  hint?: string | null;
}

export interface SetupStatus {
  sbxInstalled: boolean;
  signedIn: boolean | null;
  imagePasteOn: boolean | null;
  sshSetUp: boolean | null;
  /** sbx was updated while the previous daemon build is still running. */
  daemonRestartRequired: boolean;
  /** The CLI's explanation of the Authentication verdict. */
  authExplanation?: CheckExplanation | null;
  /** The CLI's explanation of the SSH config verdict. */
  sshExplanation?: CheckExplanation | null;
  /** Non-blocking notes about checks whose verdicts may be false alarms. */
  warnings?: string[];
  issues?: string[];
}

export interface SandboxInfo {
  name: string;
  state: string;
  agent: string;
  workspaces: string[];
}

export interface ConnectionInfo {
  host: string;
  user: string;
  port?: number;
  command: string;
}

const toCheckExplanation = (dto: CheckExplanationDto): CheckExplanation => ({
  message: dto.message,
  detail: dto.detail ?? null,
  hint: dto.hint ?? null,
});

const toOptionalCheckExplanation = (dto: CheckExplanationDto | null | undefined) => {
  if (dto === undefined) return undefined;
  return dto === null ? null : toCheckExplanation(dto);
};

export function toSetupStatus(dto: SetupStatusDto): SetupStatus {
  return {
    sbxInstalled: dto.sbx_installed,
    signedIn: dto.signed_in,
    imagePasteOn: dto.image_paste_on,
    sshSetUp: dto.ssh_set_up,
    daemonRestartRequired: dto.daemon_restart_required,
    authExplanation: toOptionalCheckExplanation(dto.auth_explanation),
    sshExplanation: toOptionalCheckExplanation(dto.ssh_explanation),
    warnings: dto.warnings ? [...dto.warnings] : undefined,
    issues: dto.issues ? [...dto.issues] : undefined,
  };
}

export function toSandboxInfo(dto: SandboxInfoDto): SandboxInfo {
  return {
    name: dto.name,
    state: dto.state,
    agent: dto.agent,
    workspaces: [...dto.workspaces],
  };
}

export function toConnectionInfo(dto: ConnectionInfoDto): ConnectionInfo {
  return {
    host: dto.host,
    user: dto.user,
    port: dto.port,
    command: dto.command,
  };
}

// The full setup check (daemon probe, diagnose, settings read) shares one invoke: StrictMode double effects and overlapping callers must not each spawn the same CLI work.
export const checkSetup = shareInFlight(async () => toSetupStatus(await sandboxIpc.checkSetup()));
// Same dedupe as checkSetup: mount + focus can overlap on one list read.
export const listSandboxes = shareInFlight(async () =>
  (await sandboxIpc.listSandboxes()).map(toSandboxInfo),
);
export const connectionInfo = async (name: string) =>
  toConnectionInfo(await sandboxIpc.connectionInfo(name));

export {
  revealMain,
  closeSplash,
  quitApp,
  openSetupWindow,
  openInstallerTerminal,
  setupSsh,
  restartDaemon,
  login,
  startSandbox,
  stopSandbox,
  restartSandbox,
  removeSandbox,
  openTerminal,
  openVSCode,
} from "./ipc/sandbox";
