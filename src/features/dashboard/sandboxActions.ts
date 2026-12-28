import {
  startSandbox,
  stopSandbox,
  restartSandbox,
  openTerminal,
  openVSCode,
} from "../../domain/sandbox";

export type SandboxAction = "start" | "stop" | "restart" | "terminal" | "vscode";

/** Where a lifecycle action was launched, so its spinner renders only in the pressed button. */
export type ActionSource = "list" | "inspector";

export type PendingAction = { action: SandboxAction; source?: ActionSource };

export const SandboxActions: Record<SandboxAction, (name: string) => Promise<string | void>> = {
  start: startSandbox,
  stop: stopSandbox,
  restart: restartSandbox,
  terminal: openTerminal,
  vscode: openVSCode,
};

/** Present-progressive labels shown in the pressed button while its action runs. */
export const SandboxActionLabels: Record<SandboxAction, string> = {
  start: "Starting…",
  stop: "Stopping…",
  restart: "Restarting…",
  terminal: "Opening terminal…",
  vscode: "Opening VS Code…",
};
