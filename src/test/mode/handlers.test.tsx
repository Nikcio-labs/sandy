import { StrictMode } from "react";
import { describe, expect, it } from "vite-plus/test";
import { Updates } from "../../features/updates";
import { mountApp } from "../mount";
import { waitFor } from "../wait";
import type { SandboxInfo } from "../../domain/sandbox";
import { listSandboxes, stopSandbox } from "../../domain/sandbox";
import {
  inspectSandboxMcp,
  loadMcpServer,
  removeMcpServer,
  unloadMcpServer,
} from "../../domain/mcp";
import {
  launchTemplate,
  readTemplateDetails,
  saveTemplate,
  updateTemplate,
} from "../../domain/templates";
import { installTauriMock } from "../tauri-mock";
import { applyOverrides, parseOverrides } from "./overrides";
import { sandboxHandlers } from "./sandboxes";
import { workflowHandlers } from "./workflows";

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

function workflowSession() {
  const mock = installTauriMock();
  const sandboxes = sandboxHandlers(mock, "ready");
  workflowHandlers(mock, sandboxes);
  return mock;
}

describe("testing-mode MCP attachments", () => {
  it("tracks load and unload while removal leaves the sandbox attachment", async () => {
    workflowSession();

    expect(await inspectSandboxMcp("web")).toEqual({
      mode: "dynamic",
      servers: ["notion"],
    });

    await loadMcpServer("linear", "web");
    expect((await inspectSandboxMcp("web")).servers).toEqual(["notion", "linear"]);

    await unloadMcpServer("notion", "web");
    expect((await inspectSandboxMcp("web")).servers).toEqual(["linear"]);

    await removeMcpServer("linear");
    expect((await inspectSandboxMcp("web")).servers).toEqual(["linear"]);

    await unloadMcpServer("linear", "web");
    expect((await inspectSandboxMcp("web")).servers).toEqual([]);
  });

  it("round-trips template MCP attachments through save, edit, and details", async () => {
    workflowSession();
    const first = await readTemplateDetails("tpl-1");

    expect(first.template.mcpServers).toEqual(["notion"]);

    const saved = await saveTemplate({
      name: "Notion app",
      workspace: "",
      agent: first.agent,
      mixins: [],
      arguments: {},
      mcpServers: ["notion", "filesystem"],
    });
    expect(saved.mcpServers).toEqual(["notion", "filesystem"]);
    expect((await readTemplateDetails(saved.id)).template.mcpServers).toEqual([
      "notion",
      "filesystem",
    ]);

    const updated = await updateTemplate(saved.id, {
      name: "Notion and linear",
      workspace: "",
      agent: first.agent,
      mixins: [],
      arguments: {},
      mcpServers: ["linear"],
    });
    expect(updated.mcpServers).toEqual(["linear"]);
    expect((await readTemplateDetails(saved.id)).template.mcpServers).toEqual(["linear"]);
  });

  it("attaches a template's servers to new sandboxes but not to a resume", async () => {
    workflowSession();

    await unloadMcpServer("notion", "web");
    await launchTemplate({ id: "tpl-1", name: "web" });
    expect((await inspectSandboxMcp("web")).servers).toEqual([]);

    await launchTemplate({ id: "tpl-1", name: "fresh" });
    expect(await inspectSandboxMcp("fresh")).toEqual({
      mode: "dynamic",
      servers: ["notion"],
    });
  });
});
