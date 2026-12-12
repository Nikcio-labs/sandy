import { StrictMode } from "react";
import { describe, expect, it } from "vite-plus/test";
import { Updates } from "../../features/updates";
import { mountApp } from "../mount";
import { waitFor } from "../wait";
import type { SandboxInfo } from "../../domain/sandbox";
import { listSandboxes, stopSandbox } from "../../domain/sandbox";
import { installTauriMock } from "../tauri-mock";
import { applyOverrides, parseOverrides } from "./overrides";
import { sandboxHandlers } from "./sandboxes";

it("offers the simulated update after StrictMode replays the startup check", async () => {
  const mock = installTauriMock();
  sandboxHandlers(mock, "update");
  const mounted = mountApp(
    <StrictMode>
      <Updates />
    </StrictMode>,
    mock,
  );
  try {
    await waitFor(() => document.body.innerText.includes("Download update"));
  } finally {
    mounted.unmount();
  }
});

function readySession() {
  const mock = installTauriMock();
  sandboxHandlers(mock, "ready");
  return mock;
}

async function runningSandbox(rows?: SandboxInfo[]) {
  const sandbox = (rows ?? (await listSandboxes())).find((row) => row.state === "running");
  if (!sandbox) throw new Error("The ready scenario needs a running sandbox.");
  return sandbox;
}

describe("testing-mode sandbox handlers", () => {
  it("keeps a stopped sandbox stopped on the next refresh", async () => {
    readySession();
    const sandbox = await runningSandbox();

    await stopSandbox(sandbox.name);

    const refreshed = await listSandboxes();
    expect(refreshed.find((row) => row.name === sandbox.name)?.state).toBe("stopped");
    expect(await listSandboxes()).toEqual(refreshed);
  });

  it("resets to the scenario rows in a fresh session", async () => {
    readySession();
    const initial = await listSandboxes();
    const sandbox = await runningSandbox(initial);
    await stopSandbox(sandbox.name);

    readySession();

    expect(await listSandboxes()).toEqual(initial);
  });

  it("lets a forced result replace the stateful command", async () => {
    const mock = readySession();
    const sandbox = await runningSandbox();
    applyOverrides(
      mock,
      parseOverrides('{"stop_sandbox":{"result":"Stop is disabled in this preview."}}'),
    );

    await expect(stopSandbox(sandbox.name)).resolves.toBe("Stop is disabled in this preview.");
    expect((await listSandboxes()).find((row) => row.name === sandbox.name)?.state).toBe("running");
  });

  it("lets a forced error replace the default command", async () => {
    const mock = readySession();
    applyOverrides(
      mock,
      parseOverrides('{"sandboxes":{"error":"Could not reach the sandbox daemon."}}'),
    );

    await expect(listSandboxes()).rejects.toThrow("Could not reach the sandbox daemon.");
  });
});
