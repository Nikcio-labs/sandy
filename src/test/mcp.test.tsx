/**
 * The MCP servers surface registers host-wide servers with the CLI, then
 * authorizes, loads, or removes them. These tests drive the real page through
 * the mocked bridge: the list reloads after every mutation, command
 * environment values stay masked, and a failed action leaves the pane usable.
 */

import { afterEach, beforeAll, describe, expect, it } from "vite-plus/test";
import { act } from "react";
import type { McpInputDto } from "../domain/ipc/mcp";
import App from "../App";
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

const field = (label: string) => {
  for (const candidate of document.querySelectorAll<HTMLLabelElement>("label")) {
    if (!candidate.textContent?.includes(label)) continue;
    const control = candidate.querySelector<
      HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement
    >("input, textarea, select");
    if (control) return control;
  }
  return null;
};

const setValue = async (
  control: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement | null,
  value: string,
  label: string,
) => {
  expect(control, `no field labelled ${label}`).toBeDefined();
  const element = control!;
  await act(async () => {
    const prototype =
      element instanceof HTMLSelectElement
        ? HTMLSelectElement.prototype
        : element instanceof HTMLTextAreaElement
          ? HTMLTextAreaElement.prototype
          : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(prototype, "value")?.set?.call(element, value);
    element.dispatchEvent(
      new Event(element instanceof HTMLSelectElement ? "change" : "input", { bubbles: true }),
    );
    await settle(20);
  });
};

const row = (name: string) =>
  document.querySelector<HTMLButtonElement>(`[data-mcp-row="${CSS.escape(name)}"]`);

const openMcpPage = async (): Promise<TauriMock> => {
  const mock = installTauri();
  mounted = mountApp(<App />, mock);
  await waitFor(() => document.querySelector(".rail button") !== null);
  await clickButton("MCP servers");
  await waitFor(() => row("notion") !== null);
  return mock;
};

const openServer = async (name: string) => {
  await click(row(name), name);
  await waitFor(
    () => document.querySelector(".pane")?.textContent?.includes(name) ?? false,
  );
};

const openDialog = async () => {
  await waitFor(() => document.querySelector("dialog[open]") !== null);
  return document.querySelector<HTMLDialogElement>("dialog[open]")!;
};

describe("MCP servers", () => {
  it("adds a local server with masked environment values and reloads the list", async () => {
    const mock = await openMcpPage();

    expect(document.querySelectorAll("[data-mcp-row]")).toHaveLength(3);
    expect(row("notion")?.textContent).toContain("Remote HTTP");
    expect(row("linear")?.textContent).toContain("Authorization required");
    expect(row("filesystem")?.textContent).toContain("Local command");

    await clickButton("Add MCP server");
    await openDialog();
    const local = [...document.querySelectorAll<HTMLLabelElement>(".mcp-kindoptions label")].find(
      (candidate) => candidate.textContent?.includes("Local executable"),
    );
    await click(local?.querySelector("input"), "Local executable");
    await waitFor(() => field("Executable") !== null);

    await setValue(field("Server name"), "local-tools", "Server name");
    await setValue(field("Executable"), "/usr/local/bin/local-tools", "Executable");
    await setValue(field("Arguments"), "--stdio\n--profile\nlocal", "Arguments");
    await clickButton("Add variable");
    await waitFor(() => document.querySelectorAll(".mcp-envrow input").length === 2);

    const envInputs = [...document.querySelectorAll<HTMLInputElement>(".mcp-envrow input")];
    expect(envInputs[1].type).toBe("password");
    await setValue(envInputs[0], "GITHUB_TOKEN", "environment variable name");
    await setValue(envInputs[1], "token-value-123", "environment variable value");
    expect(document.body.textContent).not.toContain("token-value-123");

    const add = mock.handlers.get("add_mcp_server")!;
    let added: McpInputDto | null = null;
    mock.handle("add_mcp_server", (args) => {
      added = args.input as McpInputDto;
      return add(args);
    });

    await clickButton("Add server");
    await waitFor(
      () => document.querySelector(".pane")?.textContent?.includes("local-tools") ?? false,
    );
    expect(added).toMatchObject({
      name: "local-tools",
      kind: "command",
      command: "/usr/local/bin/local-tools",
      args: ["--stdio", "--profile", "local"],
      env: [{ key: "GITHUB_TOKEN", value: "token-value-123" }],
    });
    expect(document.querySelector("dialog[open]")).toBeNull();
    await waitFor(() => document.body.innerText.includes("local-tools added."));
    expect(document.body.textContent).not.toContain("token-value-123");
    expect(document.body.textContent).not.toContain("GITHUB_TOKEN");

    await clickButton("Back to local-tools");
    await waitFor(() => row("local-tools") !== null);
    expect(row("local-tools")?.textContent).toContain("Local command");
    expect(document.body.textContent).not.toContain("token-value-123");
    expect(document.body.textContent).not.toContain("GITHUB_TOKEN");
  }, 90_000);

  it("reloads authorization state and loads into the selected running sandbox", async () => {
    const mock = await openMcpPage();
    let reads = 0;
    const list = mock.handlers.get("mcp_servers")!;
    mock.handle("mcp_servers", (args) => {
      reads += 1;
      return list(args);
    });

    await openServer("linear");
    expect(document.querySelector(".pane .mcp-status")?.textContent).toContain(
      "Authorization required",
    );

    const authorize = mock.handlers.get("authorize_mcp_server")!;
    const authorized: string[] = [];
    mock.handle("authorize_mcp_server", (args) => {
      authorized.push(String(args.name));
      return authorize(args);
    });
    await clickButton("Authorize");
    await waitFor(() => document.body.innerText.includes("Authorization finished for linear."));
    await waitFor(
      () => document.querySelector(".pane .mcp-status")?.textContent?.includes("Ready") ?? false,
    );
    expect(authorized).toEqual(["linear"]);

    const select = document.querySelector<HTMLSelectElement>("#mcp-sandbox-select");
    expect(select).not.toBeNull();
    expect([...select!.options].map((option) => option.value)).toEqual(["web"]);

    const load = mock.handlers.get("load_mcp_server")!;
    const loaded: { name: string; sandbox: string }[] = [];
    mock.handle("load_mcp_server", (args) => {
      loaded.push({ name: String(args.name), sandbox: String(args.sandbox) });
      return load(args);
    });
    await clickButton("Load into sandbox");
    await waitFor(() => loaded.length === 1);
    expect(loaded[0]).toEqual({ name: "linear", sandbox: "web" });
    await waitFor(() => document.body.innerText.includes("Loaded linear into web."));
    await waitFor(() => reads >= 2);

    await clickButton("Back to linear");
    await waitFor(() => row("linear") !== null);
    expect(row("linear")?.textContent).toContain("Ready");
  }, 90_000);

  it("imports a local Azure DevOps JSON configuration into masked fields", async () => {
    const mock = await openMcpPage();

    await clickButton("Add MCP server");
    await openDialog();
    const local = [...document.querySelectorAll<HTMLLabelElement>(".mcp-kindoptions label")].find(
      (candidate) => candidate.textContent?.includes("Local executable"),
    );
    await click(local?.querySelector("input"), "Local executable");
    await waitFor(() => field("Executable") !== null);

    await clickButton("Import JSON configuration");
    await setValue(
      field("MCP configuration JSON"),
      JSON.stringify({
        servers: {
          ado: {
            type: "stdio",
            command: "npx",
            args: ["-y", "@azure-devops/mcp", "{organization}", "--authentication", "azcli"],
            env: { ado_mcp_project: "Contoso", ado_mcp_team: "Fabrikam Team" },
          },
        },
      }),
      "MCP configuration JSON",
    );
    await clickButton("Use configuration");

    expect((field("Server name") as HTMLInputElement).value).toBe("ado");
    expect((field("Executable") as HTMLInputElement).value).toBe("npx");
    expect((field("Arguments (one per line)") as HTMLTextAreaElement).value).toBe(
      "-y\n@azure-devops/mcp\n{organization}\n--authentication\nazcli",
    );
    const envInputs = [...document.querySelectorAll<HTMLInputElement>(".mcp-envrow input")];
    expect(envInputs.map((input) => input.value)).toEqual([
      "ado_mcp_project",
      "Contoso",
      "ado_mcp_team",
      "Fabrikam Team",
    ]);
    expect(envInputs[1].type).toBe("password");
    expect(envInputs[3].type).toBe("password");

    const add = mock.handlers.get("add_mcp_server")!;
    let added: McpInputDto | null = null;
    mock.handle("add_mcp_server", (args) => {
      added = args.input as McpInputDto;
      return add(args);
    });
    await clickButton("Add server");
    await waitFor(
      () => document.querySelector(".pane")?.textContent?.includes("ado") ?? false,
    );
    expect(added).toMatchObject({
      name: "ado",
      kind: "command",
      command: "npx",
      args: ["-y", "@azure-devops/mcp", "{organization}", "--authentication", "azcli"],
      env: [
        { key: "ado_mcp_project", value: "Contoso" },
        { key: "ado_mcp_team", value: "Fabrikam Team" },
      ],
    });
    expect(document.body.textContent).not.toContain("Fabrikam Team");
  }, 90_000);

  it("shows which sandboxes have the server attached and refreshes after load", async () => {
    await openMcpPage();

    await openServer("notion");
    await waitFor(() => document.querySelector('[data-mcp-attached="web"]') !== null);
    expect(document.querySelector(".mcp-attached")?.textContent).toContain("web");
    expect(document.querySelector('[data-mcp-attached="web"]')?.textContent).toContain("Running");

    await clickButton("Back to notion");
    await waitFor(() => row("linear") !== null);
    await openServer("linear");
    await waitFor(() => document.body.innerText.includes("Not attached to any sandbox."));

    await clickButton("Load into sandbox");
    await waitFor(() => document.body.innerText.includes("Loaded linear into web."));
    await waitFor(() => document.querySelector('[data-mcp-attached="web"]') !== null);
    expect(document.querySelector('[data-mcp-attached="web"]')?.textContent).toContain("Running");

    await clickButton("Unload from sandbox");
    await waitFor(() => document.body.innerText.includes("Unloaded linear from web."));
    await waitFor(() => document.body.innerText.includes("Not attached to any sandbox."));
  }, 90_000);

  it("does not report unreadable sandboxes as detached", async () => {
    const mock = await openMcpPage();
    mock.handle("mcp_server_sandboxes", () => ({ sandboxes: [], unchecked: 2 }));
    await openServer("filesystem");

    await waitFor(() =>
      document.body.innerText.includes(
        "No attachments found in the sandboxes that could be checked.",
      ),
    );
    expect(document.body.innerText).toContain("2 sandboxes could not be checked.");
    expect(document.body.innerText).not.toContain("Not attached to any sandbox.");

    mock.handle("mcp_server_sandboxes", () => {
      throw new Error("sbx inspect failed");
    });
    await clickButton("Refresh attached sandboxes");
    await waitFor(() => document.body.innerText.includes("Couldn’t check attached sandboxes."));
    expect(document.body.innerText).toContain("sbx inspect failed");

    mock.handle("mcp_server_sandboxes", () => ({
      sandboxes: [{ name: "web", state: "running" }],
      unchecked: 0,
    }));
    await clickButton("Try again");
    await waitFor(() => document.querySelector('[data-mcp-attached="web"]') !== null);
  }, 90_000);

  it("keeps a failed load visible and retries once the CLI recovers", async () => {
    const mock = await openMcpPage();
    let attempts = 0;
    mock.handle("load_mcp_server", () => {
      attempts += 1;
      if (attempts === 1) {
        throw new Error("server CLI exited 1: cannot reach the sandbox daemon");
      }
    });

    await openServer("notion");
    await clickButton("Load into sandbox");
    await waitFor(() => document.body.innerText.includes("Couldn’t load this server"));
    expect(document.body.innerText).toContain("cannot reach the sandbox daemon");
    expect(document.querySelector(".pane")).not.toBeNull();
    expect(button("Load into sandbox")?.disabled).toBe(false);

    await clickButton("Load into sandbox");
    await waitFor(() => attempts === 2);
    await waitFor(() => document.body.innerText.includes("Loaded notion into web."));
    expect(document.body.innerText).not.toContain("Couldn’t load this server");
  }, 90_000);

  it("asks before removing a server and reloads the list after", async () => {
    const mock = await openMcpPage();
    const remove = mock.handlers.get("remove_mcp_server")!;
    const removed: string[] = [];
    mock.handle("remove_mcp_server", (args) => {
      removed.push(String(args.name));
      return remove(args);
    });

    await openServer("notion");
    await clickButton("Remove server");
    let dialog = await openDialog();
    expect(dialog.textContent).toContain("Remove notion?");
    expect(removed).toEqual([]);

    await clickButton("Cancel", dialog);
    await waitFor(() => document.querySelector("dialog[open]") === null);
    expect(removed).toEqual([]);
    expect(document.querySelector(".pane")?.textContent).toContain("notion");

    await clickButton("Remove server");
    dialog = await openDialog();
    await clickButton("Remove server", dialog);
    await waitFor(() => removed.length === 1);
    expect(removed).toEqual(["notion"]);
    await waitFor(() => row("notion") === null);
    expect(row("linear")).not.toBeNull();
    expect(row("filesystem")).not.toBeNull();
    await waitFor(() => document.body.innerText.includes("notion removed from this computer."));
    await waitFor(() => button("Add MCP server") === document.activeElement);
  }, 90_000);
});
