import { invoke } from "./transport";

export interface CheckExplanationDto {
  message: string;
  detail?: string | null;
  hint?: string | null;
}

export interface SetupStatusDto {
  sbx_installed: boolean;
  signed_in: boolean | null;
  image_paste_on: boolean | null;
  ssh_set_up: boolean | null;
  daemon_restart_required: boolean;
  auth_explanation?: CheckExplanationDto | null;
  ssh_explanation?: CheckExplanationDto | null;
  warnings?: string[];
  issues?: string[];
}

export interface SandboxInfoDto {
  name: string;
  state: string;
  agent: string;
  workspaces: string[];
}

export interface ConnectionInfoDto {
  host: string;
  user: string;
  port?: number;
  command: string;
}

export const checkSetup = () => invoke<SetupStatusDto>("check_setup");
export const revealMain = () => invoke<void>("reveal_main");
export const closeSplash = () => invoke<void>("close_splash");
export const quitApp = () => invoke<void>("quit_app");
export const openSetupWindow = () => invoke<void>("open_setup_window");
export const openInstallerTerminal = () => invoke<void>("open_installer_terminal");
export const setupSsh = () => invoke<string>("setup_ssh");
export const restartDaemon = () => invoke<string>("restart_daemon");
export const login = () => invoke<string>("login");
export const listSandboxes = () => invoke<SandboxInfoDto[]>("sandboxes");
export const startSandbox = (name: string) => invoke<string>("start_sandbox", { name });
export const stopSandbox = (name: string) => invoke<string>("stop_sandbox", { name });
export const restartSandbox = (name: string) => invoke<string>("restart_sandbox", { name });
export const removeSandbox = (name: string) => invoke<string>("remove_sandbox", { name });
export const openTerminal = (name: string) => invoke<void>("open_terminal", { name });
export const openVSCode = (name: string) => invoke<void>("open_vscode", { name });
export const connectionInfo = (name: string) =>
  invoke<ConnectionInfoDto>("connection_info", { name });
