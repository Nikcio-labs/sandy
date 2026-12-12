/**
 * The dashboard inspector's MCP gateway section reads one sandbox's mode and
 * attachments, loads host registrations into a running sandbox, and unloads
 * them again. These tests drive the real dashboard through the mocked bridge:
 * reads stay scoped to the selected sandbox, a failed refresh keeps the last
 * successful snapshot, and failed mutations stay retryable.
 */

import { afterEach, beforeAll, describe, expect, it } from "vite-plus/test";
import { act } from "react";
import App from "../App";
import type { SandboxInfoDto } from "../domain/ipc/sandbox";
import { sandboxRows } from "./fixtures";
import { desktopViewport, installTauri, mountApp, type Mounted } from "./mount";
import { settle, waitFor } from "./wait";
import type { TauriMock } from "./tauri-mock";

let mounted: Mounted | null = null;

beforeAll(() => {
  void desktopViewport();
});

afterEach(() => {
  mounted?.unmount();
  mounted = null;
});

type GatewayState = {
  mode: string | null;
  servers: string[] | null;
};

type CommandCall = {
  command: string;
  args: Record<string, unknown>;
};

type GatewayFaults = {
  inspect?: () => string | null;
  load?: (name: string, sandbox: string) => string | null;
  unload?: (name: string, sandbox: string) => string | null;
};

type GatewayHarness = {
  mock: TauriMock;
  calls: CommandCall[];
};

const MCP_COMMANDS = new Set([
  "mcp_servers",
  "inspect_sandbox_mcp",
  "load_mcp_server",
  "unload_mcp_server",
  "add_mcp_server",
  "remove_mcp_server",
  "authorize_mcp_server",
]);

const MCP_MUTATIONS = new Set([
  "load_mcp_server",
  "unload_mcp_server",
  "add_mcp_server",
  "remove_mcp_server",
  "authorize_mcp_server",
]);

const defaultStates = (): Record<string, GatewayState> => ({
  web: { mode: "static", servers: ["notion"] },
  // A stopped sandbox whose CLI inspection did not report gateway data.
  experiments: { mode: null, servers: null },
});

/**
 * A stateful gateway on top of the shared fixtures. Load and unload mutate the
 * selected sandbox's attachment list, while every MCP invocation is recorded
 * so tests can assert both the command surface and its arguments.
 */
const gatewayHarness = ({
  states = defaultStates(),
  sandboxes = sandboxRows,
  faults = {},
}: {
  states?: Record<string, GatewayState>;
  sandboxes?: SandboxInfoDto[];
  faults?: GatewayFaults;
} = {}): GatewayHarness => {
  const mock = installTauri();
  const calls: CommandCall[] = [];
  const attachments = new Map<string, GatewayState>(
    Object.entries(states).map(([sandbox, state]) => [
      sandbox,
      { mode: state.mode, servers: state.servers ? [...state.servers] : null },
    ]),
  );

  const install = (
    command: string,
    handler: (args: Record<string, unknown>) => unknown,
  ): void => {
    mock.handle(command, (args) => {
      calls.push({ command, args: { ...args } });
      return handler(args);
    });
  };

  mock.handle("sandboxes", () => sandboxes);

  const list = mock.handlers.get("mcp_servers")!;
  install("mcp_servers", (args) => list(args));

  install("inspect_sandbox_mcp", (args) => {
    const failure = faults.inspect?.();
    if (failure) throw new Error(failure);
    const state = attachments.get(String(args.sandbox));
    return state
      ? { mode: state.mode, servers: state.servers ? [...state.servers] : null }
      : { mode: null, servers: null };
  });

  install("load_mcp_server", (args) => {
    const name = String(args.name);
    const sandbox = String(args.sandbox);
    const failure = faults.load?.(name, sandbox);
    if (failure) throw new Error(failure);
    const state = attachments.get(sandbox) ?? { mode: "static", servers: [] };
    const servers = state.servers ?? [];
    attachments.set(sandbox, {
      mode: state.mode,
      servers: servers.includes(name) ? [...servers] : [...servers, name],
    });
  });

  install("unload_mcp_server", (args) => {
    const name = String(args.name);
    const sandbox = String(args.sandbox);
    const failure = faults.unload?.(name, sandbox);
    if (failure) throw new Error(failure);
    const state = attachments.get(sandbox);
    if (state?.servers) {
      attachments.set(sandbox, {
        mode: state.mode,
        servers: state.servers.filter((server) => server !== name),
      });
    }
  });

  return { mock, calls };
};

const accessibleName = (candidate: Element) =>
  candidate.getAttribute("aria-label") ?? candidate.textContent ?? "";

const button = (label: string, root: ParentNode = document) =>
  [...root.querySelectorAll<HTMLButtonElement>("button")].find((candidate) =>
    accessibleName(candidate).includes(label),
  );

const click = async (element: Element | null | undefined, label: string) => {
  expect(element, `no control labelled ${label}`).toBeDefined();
  await act(async () => {
    (element as HTMLElement).click();
    await settle(50);
  });
};

const clickButton = (label: string, root: ParentNode = document) =>
  click(button(label, root), label);

const sandboxRow = (name: string) =>
  [...document.querySelectorAll<HTMLButtonElement>(".rows .rowselect")].find(
    (candidate) => candidate.querySelector(".rowname")?.textContent === name,
  );

const openDashboard = async (harness: GatewayHarness) => {
  mounted = mountApp(<App />, harness.mock);
  await waitFor(() => sandboxRow("web") !== null, 10_000);
  await waitFor(() => document.querySelector(".insmcp") !== null, 10_000);
};

const inspectorName = () => document.querySelector(".inspector h2")?.textContent ?? "";
const mcpSection = () => document.querySelector<HTMLElement>(".insmcp");
const mcpText = () => mcpSection()?.textContent ?? "";

const attachedNames = () =>
  [...document.querySelectorAll<HTMLElement>("[data-sandbox-mcp]")].map(
    (element) => element.dataset.sandboxMcp ?? "",
  );

const openDialog = () => document.querySelector<HTMLDialogElement>("dialog[open]");

const picks = () =>
  [...document.querySelectorAll<HTMLButtonElement>("[data-mcp-pick]")].map(
    (element) => element.dataset.mcpPick ?? "",
  );

const pick = (name: string) =>
  document.querySelector<HTMLButtonElement>(`[data-mcp-pick="${name}"]`);

const openPicker = async () => {
  await clickButton("Add server");
  await waitFor(() => openDialog() !== null);
  await waitFor(() => picks().length > 0);
  return openDialog()!;
};

describe("sandbox inspector MCP gateway", () => {
  it("shows the mode and attachments, then loads a registration from the inspector", async () => {
    const harness = gatewayHarness();
    await openDashboard(harness);

    await waitFor(() => mcpText().includes("Static"));
    expect(attachedNames()).toEqual(["notion"]);
    expect(mcpSection()?.querySelector(".insmcp-count")?.textContent).toBe("1 attached");
    expect(mcpText()).toContain("Only the servers attached here are exposed to the agent.");

    const dialog = await openPicker();
    expect(dialog.textContent).toContain("Add MCP server to web");
    // The registered server already attached to this sandbox is not a candidate.
    expect(picks()).toEqual(["linear", "filesystem"]);
    expect(harness.calls.some((call) => call.command === "mcp_servers")).toBe(true);

    await click(pick("linear"), "linear candidate");
    await waitFor(() => openDialog() === null);
    await waitFor(() => attachedNames().includes("linear"));
    await waitFor(() => document.body.innerText.includes("Loaded linear into web."));

    expect(attachedNames()).toEqual(["notion", "linear"]);
    const loads = harness.calls.filter((call) => call.command === "load_mcp_server");
    expect(loads).toHaveLength(1);
    expect(loads[0].args).toEqual({ name: "linear", sandbox: "web" });
    const reads = harness.calls.filter((call) => call.command === "inspect_sandbox_mcp");
    expect(reads.some((call) => call.args.sandbox === "web")).toBe(true);
    expect(harness.calls.some((call) => call.command === "unload_mcp_server")).toBe(false);

    // Reopening after the refreshed read drops the newly attached server too.
    const reopened = await openPicker();
    expect(picks()).toEqual(["filesystem"]);
    await clickButton("Cancel", reopened);
    await waitFor(() => openDialog() === null);
  }, 90_000);

  it("keeps the picker open when loading fails and retries the same server", async () => {
    let attempts = 0;
    const harness = gatewayHarness({
      faults: {
        load: (name) => {
          attempts += 1;
          return attempts === 1 ? `${name} could not start: gateway refused the connection` : null;
        },
      },
    });
    await openDashboard(harness);
    await waitFor(() => mcpText().includes("Static"));

    await openPicker();
    await click(pick("linear"), "linear candidate");
    await waitFor(
      () =>
        openDialog()?.textContent?.includes("Couldn’t load this server into the sandbox.") ?? false,
    );
    expect(openDialog()?.textContent).toContain("gateway refused the connection");
    expect(attachedNames()).toEqual(["notion"]);
    expect(pick("linear")?.disabled).toBe(false);

    await click(pick("linear"), "linear candidate");
    await waitFor(() => openDialog() === null);
    await waitFor(() => attachedNames().includes("linear"));
    await waitFor(() => document.body.innerText.includes("Loaded linear into web."));
    expect(attempts).toBe(2);
    expect(harness.calls.filter((call) => call.command === "load_mcp_server")).toHaveLength(2);
  }, 90_000);

  it("shows a stopped sandbox's attachments without add or unload controls", async () => {
    const harness = gatewayHarness({
      states: {
        web: { mode: "static", servers: ["notion"] },
        experiments: { mode: "static", servers: ["filesystem"] },
      },
    });
    await openDashboard(harness);
    await waitFor(() => mcpText().includes("Static"));

    await click(sandboxRow("experiments"), "experiments row");
    await waitFor(() => inspectorName() === "experiments" && mcpText().includes("filesystem"));

    expect(mcpSection()?.querySelector(".insmcp-mode .badge")?.textContent).toBe("Static");
    expect(attachedNames()).toEqual(["filesystem"]);
    expect(document.querySelectorAll(".insmcp-unload")).toHaveLength(0);
    expect(button("Add server", mcpSection()!)).toBeUndefined();
    expect(mcpText()).toContain(
      "Start the sandbox to add or remove servers. Attachments stay with the sandbox across restarts.",
    );
  }, 90_000);

  it("distinguishes an empty attachment list from an unavailable gateway", async () => {
    const harness = gatewayHarness({
      states: {
        ...defaultStates(),
        scratch: { mode: "static", servers: [] },
      },
      sandboxes: [
        ...sandboxRows,
        { name: "scratch", state: "running", agent: "shell", workspace: "" },
      ],
    });
    await openDashboard(harness);
    await waitFor(() => mcpText().includes("Static"));

    await click(sandboxRow("scratch"), "scratch row");
    await waitFor(
      () => inspectorName() === "scratch" && mcpText().includes("No MCP servers attached."),
    );
    expect(attachedNames()).toEqual([]);
    expect(button("Add server", mcpSection()!)).not.toBeUndefined();
    expect(mcpText()).toContain("Add a registered server to give the agent its tools.");
    expect(mcpText()).not.toContain("Attached servers unavailable.");

    await click(sandboxRow("experiments"), "experiments row");
    // The switch must not carry the previous sandbox's attachment list.
    expect(attachedNames()).toEqual([]);
    expect(mcpText()).not.toContain("notion");
    await waitFor(() => mcpText().includes("Attached servers unavailable."));
    expect(mcpSection()?.querySelector(".insmcp-mode .badge")?.textContent).toBe(
      "Mode unavailable",
    );
    expect(mcpText()).toContain("The CLI did not report the gateway mode.");
    expect(mcpText()).toContain("The CLI did not report which servers are attached.");
    expect(button("Add server", mcpSection()!)).toBeUndefined();
    expect(button("Unload notion", mcpSection()!)).toBeUndefined();
  }, 90_000);

  it("keeps the last successful snapshot when a refresh fails", async () => {
    let failInspect = false;
    const harness = gatewayHarness({
      faults: {
        inspect: () => (failInspect ? "sbx inspect exited 1: sandbox daemon unreachable" : null),
      },
    });
    await openDashboard(harness);
    await waitFor(() => mcpText().includes("Static"));
    const readsBefore = harness.calls.filter(
      (call) => call.command === "inspect_sandbox_mcp",
    ).length;

    failInspect = true;
    await clickButton("Refresh MCP servers");
    await waitFor(() => mcpText().includes("Couldn’t refresh MCP servers."));
    expect(mcpText()).toContain("Showing the last successful read.");
    expect(mcpText()).toContain("sandbox daemon unreachable");
    expect(attachedNames()).toEqual(["notion"]);
    expect(mcpSection()?.querySelector(".insmcp-mode .badge")?.textContent).toBe("Static");
    expect(
      harness.calls.filter((call) => call.command === "inspect_sandbox_mcp").length,
    ).toBeGreaterThan(readsBefore);

    failInspect = false;
    await clickButton("Try again", mcpSection()!);
    await waitFor(() => !mcpText().includes("Couldn’t refresh MCP servers."));
    expect(attachedNames()).toEqual(["notion"]);
  }, 90_000);

  it("reports an unload failure and refreshes after a successful retry", async () => {
    let allowUnload = false;
    const harness = gatewayHarness({
      faults: {
        unload: () =>
          allowUnload ? null : "sbx mcp unload exited 1: gateway is shutting down",
      },
    });
    await openDashboard(harness);
    await waitFor(() => mcpText().includes("Static"));
    const readsBefore = harness.calls.filter(
      (call) => call.command === "inspect_sandbox_mcp",
    ).length;

    await clickButton("Unload notion");
    await waitFor(() => mcpText().includes("Couldn’t unload notion."));
    expect(mcpText()).toContain("gateway is shutting down");
    expect(attachedNames()).toEqual(["notion"]);
    expect(document.body.innerText).not.toContain("Unloaded notion from web.");
    await waitFor(
      () => harness.calls.filter((call) => call.command === "unload_mcp_server").length === 1,
    );
    const failed = harness.calls.find((call) => call.command === "unload_mcp_server");
    expect(failed?.args).toEqual({ name: "notion", sandbox: "web" });

    allowUnload = true;
    await clickButton("Try again", mcpSection()!);
    await waitFor(() => attachedNames().length === 0);
    await waitFor(() => mcpText().includes("No MCP servers attached."));
    await waitFor(() => document.body.innerText.includes("Unloaded notion from web."));
    expect(mcpText()).not.toContain("Couldn’t unload notion.");

    expect(
      harness.calls.filter((call) => call.command === "inspect_sandbox_mcp").length,
    ).toBeGreaterThan(readsBefore);
    const lastUnload = harness.calls.reduce(
      (last, call, index) => (call.command === "unload_mcp_server" ? index : last),
      -1,
    );
    expect(
      harness.calls
        .slice(lastUnload + 1)
        .some(
          (call) => call.command === "inspect_sandbox_mcp" && call.args.sandbox === "web",
        ),
    ).toBe(true);
  }, 90_000);

  it("reads only the selected sandbox and issues no MCP mutations", async () => {
    const harness = gatewayHarness();
    await openDashboard(harness);
    await waitFor(() => mcpText().includes("Static"));

    const reads = harness.calls.filter((call) => call.command === "inspect_sandbox_mcp");
    expect(reads.map((call) => call.args)).toContainEqual({ sandbox: "web" });
    expect(new Set(reads.map((call) => String(call.args.sandbox)))).toEqual(new Set(["web"]));
    expect(harness.calls.filter((call) => MCP_MUTATIONS.has(call.command))).toEqual([]);

    await click(sandboxRow("experiments"), "experiments row");
    expect(mcpText()).not.toContain("notion");
    await waitFor(() => mcpText().includes("Attached servers unavailable."));

    const afterSwitch = harness.calls.filter(
      (call) => MCP_COMMANDS.has(call.command) && call.command !== "inspect_sandbox_mcp",
    );
    expect(afterSwitch).toEqual([]);
    const inspected = new Set(
      harness.calls
        .filter((call) => call.command === "inspect_sandbox_mcp")
        .map((call) => String(call.args.sandbox)),
    );
    expect(inspected).toEqual(new Set(["web", "experiments"]));
  }, 90_000);
});
