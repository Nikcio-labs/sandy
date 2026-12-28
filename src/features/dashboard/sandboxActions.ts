import {
  startSandbox,
  stopSandbox,
  restartSandbox,
  openTerminal,
  openVSCode,
} from "../../domain/sandbox";
import { ACTION_TIMEOUT_MS, withActionTimeout } from "../../common/lib/actionTimeout";

export type SandboxAction = "start" | "stop" | "restart" | "terminal" | "vscode";

/** Where a lifecycle action was launched, so its spinner renders only in the pressed button. */
export type ActionSource = "list" | "inspector";

export type PendingAction = { action: SandboxAction; source?: ActionSource };

export const SandboxActions: Record<SandboxAction, (name: string) => Promise<string | void>> = {
  start: startSandbox,
  stop: stopSandbox,
  restart: restartSandbox,
  terminal: (name) =>
    withActionTimeout(ACTION_TIMEOUT_MS, "Opening the terminal timed out. Try again.", () =>
      openTerminal(name),
    ),
  vscode: (name) =>
    withActionTimeout(ACTION_TIMEOUT_MS, "Opening VS Code timed out. Try again.", () =>
      openVSCode(name),
    ),
};

/** Present-progressive labels shown in the pressed button while its action runs. */
export const SandboxActionLabels: Record<SandboxAction, string> = {
  start: "Starting…",
  stop: "Stopping…",
  restart: "Restarting…",
  terminal: "Opening terminal…",
  vscode: "Opening VS Code…",
};
