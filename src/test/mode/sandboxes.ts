import type { SandboxInfoDto } from "../../domain/ipc/sandbox";
import {
  connectionInfoResponse,
  sandboxRows,
  setupCliMissingResponse,
  setupCompleteResponse,
  setupDaemonRestartResponse,
  setupImagePasteOffResponse,
  setupLoginPendingResponse,
} from "../fixtures";
import type { TauriMock } from "../tauri-mock";
import { desktopHandlers } from "./desktop";

interface UpdateChannel {
  onmessage?: (
    event:
      | { event: "Started"; data: { contentLength: number } }
      | { event: "Progress"; data: { chunkLength: number } }
      | { event: "Finished" },
  ) => void;
}

// Long enough for a spinner to paint, short enough not to slow manual checks.
const ACTION_DELAY_MS = 350;

const pause = (ms: number) =>
  new Promise<void>((resolve) => {
    setTimeout(resolve, ms);
  });

export function sandboxHandlers(mock: TauriMock, preset: string) {
  desktopHandlers(mock);
  const setup = structuredClone(
    preset === "setup"
      ? setupCliMissingResponse
      : preset === "login"
        ? setupLoginPendingResponse
        : preset === "clipboard"
          ? setupImagePasteOffResponse
          : preset === "restart"
            ? setupDaemonRestartResponse
            : setupCompleteResponse,
  );
  const rows = (preset === "empty" ? [] : sandboxRows).map((row) => ({ ...row }));

  const addSandbox = (row: SandboxInfoDto) => {
    const index = rows.findIndex((candidate) => candidate.name === row.name);
    if (index === -1) rows.push({ ...row });
    else rows[index] = { ...row };
  };

  const requireInstalled = () => {
    if (!setup.sbx_installed) {
      throw new Error("The sbx CLI is not installed. Run the installer first.");
    }
  };

  const find = (name: string) => rows.find((candidate) => candidate.name === name);
  const requireSandbox = (name: string) => {
    const row = find(name);
    if (!row) throw new Error(`Local sandbox ${name} does not exist`);
    return row;
  };

  mock.handle("sandboxes", () => {
    requireInstalled();
    if (setup.daemon_restart_required) {
      throw new Error("Docker Sandboxes needs to restart.");
    }
    return rows.map((row) => ({ ...row }));
  });

  for (const [command, state, message] of [
    ["start_sandbox", "running", "Started"],
    ["stop_sandbox", "stopped", "Stopped"],
    ["restart_sandbox", "running", "Restarted"],
  ]) {
    mock.handle(command, async ({ name }) => {
      requireInstalled();
      await pause(ACTION_DELAY_MS);
      requireSandbox(String(name)).state = state;
      return message;
    });
  }

  mock.handle("remove_sandbox", async (args) => {
    const name = String(args.name);
    requireInstalled();
    await pause(ACTION_DELAY_MS);
    const index = rows.findIndex((candidate) => candidate.name === name);
    if (index === -1) throw new Error(`Local sandbox ${name} does not exist`);
    rows.splice(index, 1);
    return "Removed";
  });

  mock.handle("connection_info", (args) => connectionInfoResponse(String(args.name)));

  mock.handle("open_terminal", async (args) => {
    const name = String(args.name);
    requireInstalled();
    await pause(ACTION_DELAY_MS);
    requireSandbox(name);
  });

  mock.handle("open_vscode", async (args) => {
    const name = String(args.name);
    requireInstalled();
    await pause(ACTION_DELAY_MS);
    const row = requireSandbox(name);
    if (row.state.trim().toLowerCase() !== "running") {
      throw new Error(`Start ${name} on the dashboard before connecting.`);
    }
  });

  mock.handle("check_setup", () => structuredClone(setup));

  mock.handle("open_installer_terminal", () => {
    // The real installer runs in a visible terminal; the browser has none, so the next "Check install" sees the CLI as present.
    setup.sbx_installed = true;
  });

  mock.handle("login", async () => {
    requireInstalled();
    await pause(600);
    setup.signed_in = true;
    return "Signed in";
  });

  mock.handle("restart_daemon", async () => {
    requireInstalled();
    await pause(ACTION_DELAY_MS);
    setup.daemon_restart_required = false;
    return "Restarted Docker Sandboxes";
  });

  mock.handle("setup_ssh", async () => {
    requireInstalled();
    if (!setup.signed_in) throw new Error("Sign in to Docker before setting up SSH.");
    await pause(ACTION_DELAY_MS);
    setup.ssh_set_up = true;
    return "";
  });

  for (const command of [
    "close_splash",
    "quit_app",
    "plugin:event|emit",
    "plugin:opener|open_url",
    "plugin:opener|open_path",
  ]) {
    mock.handle(command, () => {});
  }

  let updateInstalled = false;
  let nextUpdateRid = 1;
  const updateMetadata = () => ({
    rid: nextUpdateRid++,
    currentVersion: "0.1.0",
    version: "0.2.0",
    date: "2026-12-12T00:00:00.000Z",
    body: ["## What's new", "", "- Faster sandbox refreshes", "- Clearer setup guidance"].join(
      "\n",
    ),
    rawJson: {},
  });

  mock.handle("plugin:updater|check", () =>
    preset === "update" && !updateInstalled ? updateMetadata() : null,
  );

  mock.handle("plugin:updater|download_and_install", async (args) => {
    if (preset !== "update" || updateInstalled) {
      throw new Error("No update is available.");
    }
    const channel = args.onEvent as UpdateChannel | undefined;
    const chunks = 5;
    const total = chunks * 512 * 1024;
    channel?.onmessage?.({ event: "Started", data: { contentLength: total } });
    for (let chunk = 1; chunk <= chunks; chunk += 1) {
      await pause(120);
      channel?.onmessage?.({ event: "Progress", data: { chunkLength: total / chunks } });
    }
    await pause(120);
    channel?.onmessage?.({ event: "Finished" });
    await pause(ACTION_DELAY_MS);
    updateInstalled = true;
  });

  mock.handle("plugin:process|restart", () => {});

  return { find, add: addSandbox };
}
