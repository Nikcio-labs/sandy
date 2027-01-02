/** The MCP servers surface registers host-wide servers with the CLI, then authorizes, loads, or removes them. These tests drive the real page through the mocked bridge: the list reloads after every mutation, command environment values stay masked, and a failed action leaves the pane usable. */

import { afterEach, beforeAll, describe, expect, it } from "vite-plus/test";
import { page } from "vite-plus/test/browser";
import { act } from "react";
import type { McpInputDto } from "../domain/ipc/mcp";
import App from "../App";
import { desktopViewport, installTauri, mountApp, type Mounted } from "./mount";
import { settle, waitFor, waitForEntrance } from "./wait";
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
    const control =
      (candidate.control as HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement | null) ??
      candidate.querySelector<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>(
        "input, textarea, select",
      );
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

/** The custom select opens a styled listbox; choose an option by its text. */
const choose = async (control: HTMLElement | null, value: string, label: string) => {
  expect(control, `no field labelled ${label}`).toBeDefined();
  await act(async () => {
    control!.click();
    await settle(20);
  });
  const option = [...document.querySelectorAll<HTMLElement>('[role="option"]')].find(
    (candidate) => candidate.textContent?.trim() === value,
  );
  expect(option, `no option ${value} for ${label}`).toBeDefined();
  await act(async () => {
    option!.click();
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
  await waitFor(() => button("Saved (3)") !== undefined);
  await clickButton("Saved (3)");
  await waitFor(() => row("notion") !== null);
  return mock;
};

const openServer = async (name: string) => {
  await click(row(name), name);
  await waitFor(() => document.querySelector(".pane")?.getAttribute("aria-label") === name);
};

const openDialog = async () => {
  await waitFor(() => document.querySelector("dialog[open]") !== null);
  return document.querySelector<HTMLDialogElement>("dialog[open]")!;
};

describe("MCP servers", () => {
  it("focuses Name when the add dialog opens for a custom server or catalog preset", async () => {
    await openMcpPage();
    await clickButton("Catalog");
    await clickButton("Custom server");
    await openDialog();
    await waitFor(() => document.activeElement === field("Name"));
    expect(document.activeElement).toBe(field("Name"));
    await clickButton("Cancel");
    await waitFor(() => document.querySelector("dialog[open]") === null);

    await clickButton("GitHub");
    await openDialog();
    await waitFor(() => document.activeElement === field("Name"));
    expect(document.activeElement).toBe(field("Name"));
  });

  it("uses only the selected GitHub sign-in method and publishes its loopback callback", async () => {
    const mock = await openMcpPage();
    const requests: McpInputDto[] = [];
    mock.handle("add_mcp_server", ({ input }) => requests.push(input as McpInputDto));
    await clickButton("Catalog");
    await clickButton("GitHub");
    const dialog = await openDialog();
    await setValue(field("Personal access token"), "unused-token", "Personal access token");
    await click(dialog.querySelector("summary"), "GitHub settings");
    await click(field("Use browser sign-in"), "Use browser sign-in");
    await setValue(field("Callback port"), "9010", "Callback port");
    await setValue(field("OAuth client ID"), "example", "OAuth client ID");
    await setValue(field("OAuth client secret"), "synthetic-value", "OAuth client secret");
    await clickButton("Add server", dialog);
    expect(requests[0].args).toEqual([
      "run",
      "-e",
      "GITHUB_OAUTH_CALLBACK_PORT",
      "-e",
      "GITHUB_OAUTH_CLIENT_ID",
      "-e",
      "GITHUB_OAUTH_CLIENT_SECRET",
      "-p",
      "127.0.0.1:9010:9010",
      "-i",
      "--rm",
      "ghcr.io/github/github-mcp-server",
    ]);
    expect(requests[0].env).toEqual([
      { key: "GITHUB_OAUTH_CALLBACK_PORT", value: "9010" },
      { key: "GITHUB_OAUTH_CLIENT_ID", value: "example" },
      { key: "GITHUB_OAUTH_CLIENT_SECRET", value: "synthetic-value" },
    ]);
  });

  it("validates named MongoDB connections and defaults to read-only without a primary URI", async () => {
    const mock = await openMcpPage();
    const requests: McpInputDto[] = [];
    mock.handle("add_mcp_server", ({ input }) => requests.push(input as McpInputDto));
    await clickButton("Catalog");
    await clickButton("MongoDB");
    const dialog = await openDialog();
    await click(dialog.querySelector("summary"), "MongoDB settings");
    await click(dialog.querySelector("details details summary"), "Connections and tools");
    const connections = field("Named connections");
    expect(connections?.type).toBe("password");
    await setValue(connections, "{}", "Named connections");
    await clickButton("Add server", dialog);
    expect(requests).toHaveLength(0);
    const entries = '{"analytics":"mongodb://localhost:27017"}';
    await setValue(connections, entries, "Named connections");
    await clickButton("Add server", dialog);
    expect(requests[0].args).toEqual(["-y", "mongodb-mcp-server@latest", "--readOnly"]);
    expect(requests[0].env).toEqual([{ key: "MDB_MCP_CONNECTION_STRINGS", value: entries }]);
  });

  it("combines provider URL controls with advanced OAuth and masked request headers", async () => {
    const mock = await openMcpPage();
    const requests: McpInputDto[] = [];
    mock.handle("add_mcp_server", ({ input }) => requests.push(input as McpInputDto));
    await clickButton("Catalog");
    await clickButton("Supabase");
    const dialog = await openDialog();
    await setValue(field("Server URL"), "https://mcp.supabase.com/mcp?other=keep", "Server URL");
    await click(dialog.querySelector("summary"), "Supabase settings");
    await setValue(field("Project reference"), "demo", "Project reference");
    await click(field("Read-only tools"), "Read-only tools");
    await click(dialog.querySelectorAll("summary")[1], "Advanced");
    await setValue(field("Client secret"), "test-secret", "Client secret");
    await clickButton("Add server", dialog);
    expect(requests).toHaveLength(0);
    expect(dialog.textContent).toContain("Enter the client ID");
    await setValue(field("Client ID"), "example", "Client ID");
    await setValue(field("OAuth scopes"), "read\nwrite", "OAuth scopes");
    await setValue(field("Callback port"), "65536", "Callback port");
    await clickButton("Add server", dialog);
    expect(requests).toHaveLength(0);
    await setValue(field("Callback port"), "4321", "Callback port");
    await clickButton("Add header", dialog);
    await setValue(field("HTTP header name"), "X-API-Key", "HTTP header name");
    await setValue(field("HTTP header value"), "header-secret", "HTTP header value");
    expect(field("HTTP header value")?.type).toBe("password");
    expect(dialog.innerText).not.toContain("header-secret");
    await clickButton("Add server", dialog);
    expect(requests).toMatchObject([
      {
        url: "https://mcp.supabase.com/mcp?other=keep&project_ref=demo&read_only=true",
        clientId: "example",
        remote: {
          clientSecret: "test-secret",
          scopes: ["read", "write"],
          callbackPort: 4321,
          headers: [{ key: "X-API-Key", value: "header-secret" }],
        },
      },
    ]);
  });

  it("merges Azure credentials, tool domains, and launch overrides without putting tokens in arguments", async () => {
    const mock = await openMcpPage();
    const requests: McpInputDto[] = [];
    mock.handle("add_mcp_server", ({ input }) => requests.push(input as McpInputDto));
    await clickButton("Catalog");
    await clickButton("Azure DevOps");
    const dialog = await openDialog();
    await setValue(field("Organization"), "contoso", "Organization");
    await click(dialog.querySelector("summary"), "Azure DevOps settings");
    await choose(field("Authentication"), "Bearer token", "Authentication");
    await setValue(
      dialog.querySelector<HTMLInputElement>("input[type=password]"),
      "synthetic-token",
      "Bearer token",
    );
    await setValue(field("Tool domains"), "wiki,work-items,core", "Tool domains");
    await setValue(field("Default project"), "Example", "Default project");
    await click(dialog.querySelectorAll("summary")[1], "Advanced");
    await setValue(field("Program"), "/opt/npx", "Program");
    await setValue(field("Arguments"), "-y\n@azure-devops/mcp@latest\n{organization}", "Arguments");
    await setValue(field("Folder"), "/tmp/work", "Folder");
    // Catalog settings already populate the Advanced variables list.
    expect(field("Environment variable name, row 1")?.value).toBe("ADO_MCP_AUTH_TOKEN");
    expect(field("Environment variable value, row 1")?.type).toBe("password");
    expect(field("Environment variable name, row 2")?.value).toBe("ado_mcp_project");
    expect(field("Environment variable value, row 2")?.value).toBe("Example");
    await clickButton("Add variable", dialog);
    await setValue(field("Environment variable name, row 3"), "ado_mcp_auth_token", "Variable");
    await setValue(field("Environment variable value, row 3"), "extra", "Value");
    await clickButton("Add server", dialog);
    expect(requests).toHaveLength(0);
    expect(dialog.innerText).toContain("listed twice");
    await setValue(field("Environment variable name, row 3"), "EXTRA", "Variable");
    await clickButton("Add server", dialog);
    expect(requests).toMatchObject([
      {
        command: "/opt/npx",
        dir: "/tmp/work",
        args: [
          "-y",
          "@azure-devops/mcp@latest",
          "contoso",
          "--authentication",
          "envvar",
          "-d",
          "core",
          "wiki",
          "work-items",
        ],
        env: [
          { key: "ADO_MCP_AUTH_TOKEN", value: "synthetic-token" },
          { key: "ado_mcp_project", value: "Example" },
          { key: "EXTRA", value: "extra" },
        ],
      },
    ]);
  });

  it("keeps catalog variables and remote tokens in sync with Advanced and toggles secrets without stealing focus", async () => {
    await openMcpPage();
    await clickButton("Catalog");
    await clickButton("GitHub");
    const dialog = await openDialog();

    // Wide configuration dialog uses the shared wide Dialog size without spanning the whole desktop viewport.
    await waitForEntrance();
    expect(dialog.dataset.size).toBe("wide");
    expect(dialog.getBoundingClientRect().width).toBeGreaterThan(600);
    expect(dialog.getBoundingClientRect().width).toBeLessThanOrEqual(720);

    const tokenInput = field("Personal access token") as HTMLInputElement;
    expect(tokenInput.type).toBe("password");
    await setValue(tokenInput, "ghp_example123", "Personal access token");

    // Clicking the eye button toggles visibility without shifting focus away from the input.
    tokenInput.focus();
    expect(document.activeElement).toBe(tokenInput);
    const toggle = button("Show value", dialog)!;
    await act(async () => {
      toggle.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, cancelable: true }));
      toggle.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true }));
      toggle.click();
      await settle(20);
    });
    expect(tokenInput.type).toBe("text");
    expect(toggle.getAttribute("aria-pressed")).toBe("true");
    expect(document.activeElement).toBe(tokenInput);

    await act(async () => {
      toggle.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, cancelable: true }));
      toggle.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true }));
      toggle.click();
      await settle(20);
    });
    expect(tokenInput.type).toBe("password");
    expect(document.activeElement).toBe(tokenInput);

    // Focusing another field and pressing the eye toggle keeps focus off the toggle button.
    const nameInput = field("Name") as HTMLInputElement;
    nameInput.focus();
    await act(async () => {
      toggle.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, cancelable: true }));
      toggle.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true }));
      toggle.click();
      await settle(20);
    });
    expect(tokenInput.type).toBe("text");
    expect(document.activeElement).toBe(nameInput);

    // Catalog settings sync two-way with Advanced variables.
    await click(dialog.querySelector("summary"), "GitHub settings");
    await click(field("Read-only tools"), "Read-only tools");
    await setValue(field("Toolsets"), "repos,issues", "Toolsets");
    await click(dialog.querySelectorAll("summary")[1], "Advanced");

    expect(field("Environment variable name, row 1")?.value).toBe("GITHUB_PERSONAL_ACCESS_TOKEN");
    expect(field("Environment variable value, row 1")?.type).toBe("password");
    expect(field("Environment variable name, row 2")?.value).toBe("GITHUB_READ_ONLY");
    expect(field("Environment variable value, row 2")?.value).toBe("1");
    expect(field("Environment variable value, row 2")?.type).toBe("text");
    expect(field("Environment variable name, row 3")?.value).toBe("GITHUB_TOOLSETS");
    expect(field("Environment variable value, row 3")?.value).toBe("repos,issues");

    // Editing or removing a synced variable in Advanced updates the catalog controls above.
    await setValue(field("Environment variable value, row 3"), "repos,pull_requests", "Toolsets");
    expect(field("Toolsets")?.value).toBe("repos,pull_requests");
    await clickButton("Remove environment variable GITHUB_READ_ONLY", dialog);
    expect((field("Read-only tools") as HTMLInputElement).checked).toBe(false);

    // Switching to browser sign-in swaps PAT for callback port in Advanced variables.
    await click(field("Use browser sign-in"), "Use browser sign-in");
    const keysAfterOAuth = [
      ...dialog.querySelectorAll<HTMLInputElement>('.mcp-envrow input[placeholder="VARIABLE_NAME"]'),
    ].map((input) => input.value);
    expect(keysAfterOAuth).not.toContain("GITHUB_PERSONAL_ACCESS_TOKEN");
    expect(keysAfterOAuth).toContain("GITHUB_OAUTH_CALLBACK_PORT");

    await clickButton("Cancel", dialog);

    // Remote provider API key stays in sync with Advanced HTTP headers.
    await clickButton("Linear");
    const linearDialog = await openDialog();
    await click(linearDialog.querySelector("summary"), "Linear settings");
    await setValue(field("Linear API key"), "lin_api_example", "Linear API key");
    await click(linearDialog.querySelectorAll("summary")[1], "Advanced");
    expect(field("HTTP header name, row 1")?.value).toBe("Authorization");
    expect(field("HTTP header value, row 1")?.value).toBe("Bearer lin_api_example");
    expect(field("HTTP header value, row 1")?.type).toBe("password");
    await setValue(field("HTTP header value, row 1"), "Bearer lin_api_updated", "Authorization");
    expect(field("Linear API key")?.value).toBe("lin_api_updated");
    await clickButton("Remove HTTP header Authorization", linearDialog);
    expect(field("Linear API key")?.value).toBe("");
    await clickButton("Cancel", linearDialog);
  });

  it("finds Jira by tool, avoids duplicate names and validates an Azure organization", async () => {
    const mock = installTauri();
    mounted = mountApp(<App />, mock);
    await waitFor(() => button("MCP servers") !== undefined);
    await clickButton("MCP servers");
    await waitFor(() => button("Saved (3)") !== undefined);
    const search = document.querySelector<HTMLInputElement>('[aria-label="Search catalog"]');
    await setValue(search, "jira", "Search catalog");
    expect(document.querySelectorAll(".mcp-card")).toHaveLength(1);
    await clickButton("Atlassian");
    expect(field("Server URL")?.value).toBe("https://mcp.atlassian.com/v2/mcp");
    await clickButton("Cancel");
    await setValue(search, "", "Search catalog");
    await clickButton("Linear");
    expect(field("Name")?.value).toBe("linear-2");
    await clickButton("Cancel");
    await clickButton("Azure DevOps");
    const dialog = await openDialog();
    const add = mock.handlers.get("add_mcp_server")!;
    const requests: McpInputDto[] = [];
    mock.handle("add_mcp_server", (args) => {
      requests.push(args.input as McpInputDto);
      return add(args);
    });
    await setValue(field("Organization"), "https://dev.azure.com/team", "Organization");
    await clickButton("Add server", dialog);
    expect(requests).toHaveLength(0);
    expect(dialog.textContent).toContain("Enter only your Azure DevOps organization");
    await setValue(field("Organization"), "team", "Organization");
    await clickButton("Add server", dialog);
    expect(requests).toMatchObject([
      {
        name: "azure-devops",
        kind: "command",
        command: "npx",
        args: ["-y", "@azure-devops/mcp", "team"],
      },
    ]);
  });

  it("adds a local server with masked environment values and reloads the list", async () => {
    const mock = await openMcpPage();

    expect(document.querySelectorAll("[data-mcp-row]")).toHaveLength(3);
    expect(row("notion")?.textContent).toContain("Web server");
    expect(row("linear")?.textContent).toContain("Sign-in needed");
    expect(row("filesystem")?.textContent).toContain("Local app");

    await clickButton("Add server");
    await clickButton("Custom server");
    const dialog = await openDialog();
    const local = [
      ...document.querySelectorAll<HTMLLabelElement>(".options.three label.option"),
    ].find((candidate) => candidate.textContent?.includes("Local app"));
    await click(local?.querySelector("input"), "Local app");
    await waitFor(() => field("Program") !== null);

    await setValue(field("Name"), "local-tools", "Name");
    await setValue(field("Program"), "/usr/local/bin/local-tools", "Program");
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

    await clickButton("Add server", dialog);
    await waitFor(
      () => document.querySelector(".pane")?.getAttribute("aria-label") === "local-tools",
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

    await clickButton("Back to MCP servers");
    await waitFor(() => row("local-tools") !== null);
    expect(row("local-tools")?.textContent).toContain("Local app");
    expect(document.body.textContent).not.toContain("token-value-123");
    expect(document.body.textContent).not.toContain("GITHUB_TOKEN");
  }, 90_000);

  it("blocks a local server with an invalid folder or blank variable value until corrected", async () => {
    const mock = await openMcpPage();
    const add = mock.handlers.get("add_mcp_server")!;
    const requests: McpInputDto[] = [];
    mock.handle("add_mcp_server", (args) => {
      requests.push(args.input as McpInputDto);
      return add(args);
    });
    await clickButton("Add server");
    await clickButton("Custom server");
    const dialog = await openDialog();
    const local = [
      ...document.querySelectorAll<HTMLLabelElement>(".options.three label.option"),
    ].find((candidate) => candidate.textContent?.includes("Local app"));
    await click(local?.querySelector("input"), "Local app");
    await waitFor(() => field("Program") !== null);
    await setValue(field("Name"), "validate-local", "Name");
    await setValue(field("Program"), "npx", "Program");
    await setValue(field("Arguments"), "-y\nsome-package", "Arguments");
    await setValue(field("Folder"), "relative/path", "Folder");
    await clickButton("Add variable", dialog);
    await waitFor(() => document.querySelectorAll(".mcp-envrow input").length >= 1);
    await setValue(field("Environment variable name, row 1"), "EMPTY_VALUE", "Variable");

    await clickButton("Add server", dialog);
    expect(requests).toHaveLength(0);
    expect(dialog.textContent).toContain("Enter an absolute folder path.");
    expect(field("Folder")?.getAttribute("aria-invalid")).toBe("true");
    expect(document.activeElement).toBe(field("Folder"));

    await setValue(field("Folder"), "/tmp/work", "Folder");
    await clickButton("Add server", dialog);
    expect(requests).toHaveLength(0);
    expect(dialog.textContent).toContain("Enter a value, or remove this row.");
    expect(field("Environment variable value, row 1")?.getAttribute("aria-invalid")).toBe("true");
    expect(document.activeElement).toBe(field("Environment variable value, row 1"));

    await setValue(field("Environment variable value, row 1"), "usable", "Variable value");
    await clickButton("Add server", dialog);
    await waitFor(() => requests.length === 1);
    expect(requests[0]).toMatchObject({
      name: "validate-local",
      kind: "command",
      dir: "/tmp/work",
      env: [{ key: "EMPTY_VALUE", value: "usable" }],
    });
    await waitFor(() => document.querySelector("dialog[open]") === null);
  }, 90_000);

  it("allows a local server without a folder and with an untouched variable row", async () => {
    const mock = await openMcpPage();
    const add = mock.handlers.get("add_mcp_server")!;
    const requests: McpInputDto[] = [];
    mock.handle("add_mcp_server", (args) => {
      requests.push(args.input as McpInputDto);
      return add(args);
    });
    await clickButton("Add server");
    await clickButton("Custom server");
    const dialog = await openDialog();
    const local = [
      ...document.querySelectorAll<HTMLLabelElement>(".options.three label.option"),
    ].find((candidate) => candidate.textContent?.includes("Local app"));
    await click(local?.querySelector("input"), "Local app");
    await waitFor(() => field("Program") !== null);
    await setValue(field("Name"), "no-folder-local", "Name");
    await setValue(field("Program"), "npx", "Program");
    await setValue(field("Arguments"), "-y\nsome-package", "Arguments");
    await clickButton("Add variable", dialog);
    await waitFor(() => document.querySelectorAll(".mcp-envrow input").length >= 1);
    await clickButton("Add server", dialog);
    await waitFor(() => requests.length === 1);
    expect(requests[0]).toMatchObject({
      name: "no-folder-local",
      kind: "command",
      dir: "",
      env: [],
    });
  }, 90_000);

  it("validates folder and variable values in local preset settings", async () => {
    const mock = await openMcpPage();
    const add = mock.handlers.get("add_mcp_server")!;
    const requests: McpInputDto[] = [];
    mock.handle("add_mcp_server", (args) => {
      requests.push(args.input as McpInputDto);
      return add(args);
    });
    await clickButton("Catalog");
    await clickButton("Playwright");
    const dialog = await openDialog();
    const advanced = [...dialog.querySelectorAll("summary")].find((summary) =>
      summary.textContent?.trim().startsWith("Advanced"),
    );
    await click(advanced, "Advanced");
    await setValue(field("Folder"), "relative/preset", "Folder");
    await clickButton("Add server", dialog);
    expect(requests).toHaveLength(0);
    expect(dialog.textContent).toContain("Enter an absolute folder path.");
    expect(document.activeElement).toBe(field("Folder"));

    await setValue(field("Folder"), "/tmp/preset", "Folder");
    await clickButton("Add variable", dialog);
    await waitFor(() => document.querySelectorAll(".mcp-envrow input").length >= 1);
    await setValue(field("Environment variable name, row 1"), "PRESET_EMPTY", "Variable");
    await clickButton("Add server", dialog);
    expect(requests).toHaveLength(0);
    expect(dialog.textContent).toContain("Enter a value, or remove this row.");
    expect(document.activeElement).toBe(field("Environment variable value, row 1"));

    await setValue(field("Environment variable value, row 1"), "present", "Variable value");
    await clickButton("Add server", dialog);
    await waitFor(() => requests.length === 1);
    expect(requests[0]).toMatchObject({
      name: "playwright",
      kind: "command",
      dir: "/tmp/preset",
      env: [{ key: "PRESET_EMPTY", value: "present" }],
    });
  }, 90_000);

  it("signs in and uses the server in the selected running sandbox", async () => {
    const mock = await openMcpPage();
    let reads = 0;
    const list = mock.handlers.get("mcp_servers")!;
    mock.handle("mcp_servers", (args) => {
      reads += 1;
      return list(args);
    });

    await openServer("linear");
    expect(document.querySelector(".pane .mcp-status")?.textContent).toContain("Sign-in needed");

    const authorize = mock.handlers.get("authorize_mcp_server")!;
    const authorized: string[] = [];
    mock.handle("authorize_mcp_server", (args) => {
      authorized.push(String(args.name));
      return authorize(args);
    });
    await clickButton("Sign in");
    await waitFor(() => document.body.innerText.includes("Signed in to linear."));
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
    await clickButton("Add to sandbox");
    await waitFor(() => loaded.length === 1);
    expect(loaded[0]).toEqual({ name: "linear", sandbox: "web" });
    await waitFor(() => document.body.innerText.includes("Added linear to web."));
    await waitFor(() => reads >= 2);
    // Once attached, the sandbox leaves the Add dropdown and offers Stop using on its row.
    await waitFor(() => document.querySelector("#mcp-sandbox-select") === null);
    expect(document.body.innerText).toContain("Already added to every running sandbox.");

    await clickButton("Back to MCP servers");
    await waitFor(() => row("linear") !== null);
    expect(row("linear")?.textContent).toContain("Ready");
  }, 90_000);

  it("shows catalog logos from inspect metadata, sandbox avatars otherwise, and row-level stop using", async () => {
    const mock = await openMcpPage();

    // Saved list rows use the shared sandbox Avatar tile.
    expect(row("notion")?.querySelector(".avatar")).not.toBeNull();
    expect(row("filesystem")?.querySelector(".avatar")).not.toBeNull();

    // Known catalog server displays its logo in the detail header based on sbx mcp inspect.
    await openServer("notion");
    await waitFor(() => document.querySelector('[data-mcp-logo="notion"]') !== null);
    await waitFor(() => document.querySelector('[data-mcp-attached="web"]') !== null);
    expect(document.querySelector(".mcp-attached")?.textContent).toContain("web");
    expect(document.querySelector('[data-mcp-attached="web"]')?.textContent).toContain("Running");
    expect(
      button("Stop using", document.querySelector('[data-mcp-attached="web"]')!),
    ).toBeDefined();
    expect(document.querySelector("#mcp-sandbox-select")).toBeNull();

    // Unrecognized custom server keeps the generated Avatar tile without a catalog logo.
    await clickButton("Back to MCP servers");
    await waitFor(() => row("filesystem") !== null);
    await openServer("filesystem");
    await waitFor(() => document.body.innerText.includes("Not used in any sandbox."));
    expect(document.querySelector("[data-mcp-logo]")).toBeNull();
    expect(document.querySelector(".panehead .avatar")).not.toBeNull();

    // Renamed catalog server still matches by inspected URL, not by name.
    mock.handle("inspect_mcp_server", () => ({
      url: "https://mcp.datadoghq.eu/v1/mcp?toolsets=apm",
      registryUrl: null,
      image: null,
      command: [],
    }));
    await clickButton("Back to MCP servers");
    await waitFor(() => row("linear") !== null);
    await openServer("linear");
    await waitFor(() => document.querySelector('[data-mcp-logo="datadog"]') !== null);
    await waitFor(() => document.body.innerText.includes("Not used in any sandbox."));
    await clickButton("Sign in");
    await waitFor(() => document.body.innerText.includes("Signed in to linear."));

    await clickButton("Add to sandbox");
    await waitFor(() => document.body.innerText.includes("Added linear to web."));
    await waitFor(() => document.querySelector('[data-mcp-attached="web"]') !== null);
    expect(document.querySelector('[data-mcp-attached="web"]')?.textContent).toContain("Running");
    expect(document.querySelector("#mcp-sandbox-select")).toBeNull();

    await clickButton("Stop using", document.querySelector('[data-mcp-attached="web"]')!);
    await waitFor(() => document.body.innerText.includes("Removed linear from web."));
    await waitFor(() => document.body.innerText.includes("Not used in any sandbox."));
    await waitFor(() => document.querySelector("#mcp-sandbox-select") !== null);
  }, 90_000);

  it("keeps long attached sandbox names inside the pane with Stop using visible", async () => {
    const mock = await openMcpPage();
    const realisticName = "feature-add-payment-webhook-verification";
    const maximumName = "w" + "a".repeat(127);
    mock.handle("mcp_server_sandboxes", () => ({
      sandboxes: [
        { name: realisticName, state: "running" },
        { name: maximumName, state: "stopped" },
      ],
      stopped: 0,
      unchecked: 0,
    }));

    await page.viewport(600, 700);
    try {
      await openServer("notion");
      await waitFor(() => document.querySelector(`[data-mcp-attached="${maximumName}"]`) !== null);
      const pane = document.querySelector<HTMLElement>(".panecontent")!;
      const list = document.querySelector<HTMLElement>(".mcp-attached")!;
      const paneRect = pane.getBoundingClientRect();

      expect(pane.scrollWidth).toBeLessThanOrEqual(pane.clientWidth + 1);
      expect(list.scrollWidth).toBeLessThanOrEqual(list.clientWidth + 1);

      const runningRow = document.querySelector<HTMLElement>(
        `[data-mcp-attached="${realisticName}"]`,
      )!;
      const runningName = runningRow.querySelector<HTMLElement>(".mcp-attached-name")!;
      const stop = runningRow.querySelector<HTMLButtonElement>(".mcp-attached-remove")!;
      const stopRect = stop.getBoundingClientRect();
      expect(runningRow.getBoundingClientRect().right).toBeLessThanOrEqual(paneRect.right);
      expect(stopRect.left).toBeGreaterThanOrEqual(paneRect.left);
      expect(stopRect.right).toBeLessThanOrEqual(paneRect.right);
      expect(stopRect.right).toBeLessThanOrEqual(window.innerWidth);
      expect(runningRow.textContent).toContain("Running");
      // The full name remains available to assistive tech and on hover while the visible label ellipsizes.
      expect(runningName.textContent).toBe(realisticName);
      expect(runningName.title).toBe(realisticName);
      expect(runningName.scrollWidth).toBeGreaterThan(runningName.clientWidth);

      const stoppedRow = document.querySelector<HTMLElement>(
        `[data-mcp-attached="${maximumName}"]`,
      )!;
      const stoppedName = stoppedRow.querySelector<HTMLElement>(".mcp-attached-name")!;
      expect(stoppedRow.getBoundingClientRect().right).toBeLessThanOrEqual(paneRect.right);
      expect(stoppedName.scrollWidth).toBeGreaterThan(stoppedName.clientWidth);
    } finally {
      await desktopViewport();
    }
  }, 90_000);

  it("reports stopped sandboxes that were not checked separately from unreadable sandboxes", async () => {
    const mock = await openMcpPage();
    mock.handle("mcp_server_sandboxes", () => ({ sandboxes: [], stopped: 2, unchecked: 0 }));
    await openServer("filesystem");

    await waitFor(() =>
      document.body.innerText.includes("2 stopped sandboxes were not checked."),
    );
    expect(document.body.innerText).toContain("Not used in any running sandbox.");
    expect(document.body.innerText).not.toContain("Couldn’t check");
    expect(document.querySelector("#mcp-sandbox-select")).not.toBeNull();
    expect(button("Add to sandbox")?.disabled).toBe(false);

    mock.handle("mcp_server_sandboxes", () => ({ sandboxes: [], stopped: 0, unchecked: 2 }));
    await clickButton("Refresh sandboxes");
    await waitFor(() =>
      document.body.innerText.includes("Not used in any sandbox that could be checked."),
    );
    expect(document.body.innerText).toContain("Couldn’t check 2 sandboxes.");
    expect(document.body.innerText).not.toContain("Not used in any sandbox.");
    expect(document.querySelector("#mcp-sandbox-select")).toBeNull();
    expect(button("Add to sandbox")).toBeUndefined();

    mock.handle("mcp_server_sandboxes", () => {
      throw new Error("sbx inspect failed");
    });
    await clickButton("Refresh sandboxes");
    await waitFor(() => document.body.innerText.includes("Couldn’t check sandboxes."));
    expect(document.body.innerText).toContain("sbx inspect failed");
    expect(document.body.innerText).toContain("Showing the last check.");
    expect(document.body.innerText).toContain("Not used in any sandbox that could be checked.");
    expect(document.querySelector("#mcp-sandbox-select")).toBeNull();
    expect(button("Add to sandbox")).toBeUndefined();

    mock.handle("mcp_server_sandboxes", () => ({
      sandboxes: [{ name: "web", state: "running" }],
      stopped: 0,
      unchecked: 0,
    }));
    await clickButton("Try again");
    await waitFor(() => document.querySelector('[data-mcp-attached="web"]') !== null);
    expect(document.body.innerText).not.toContain("Couldn’t check sandboxes.");
    expect(document.querySelector("#mcp-sandbox-select")).toBeNull();
  }, 90_000);

  it("withholds Add to sandbox when the first usage check fails or is pending", async () => {
    const mock = await openMcpPage();
    mock.handle("mcp_server_sandboxes", () => {
      throw new Error("sbx inspect timed out");
    });
    await openServer("filesystem");

    await waitFor(() => document.body.innerText.includes("Couldn’t check sandboxes."));
    expect(document.body.innerText).toContain("sbx inspect timed out");
    expect(button("Try again")?.disabled).toBe(false);
    expect(document.querySelector("#mcp-sandbox-select")).toBeNull();
    expect(button("Add to sandbox")).toBeUndefined();
    expect(document.body.innerText).not.toContain("Already added to every running sandbox.");

    let release = () => {};
    mock.handle(
      "mcp_server_sandboxes",
      () =>
        new Promise((resolve) => {
          release = () => resolve({ sandboxes: [], stopped: 0, unchecked: 0 });
        }),
    );
    await clickButton("Try again");
    await waitFor(() => document.body.innerText.includes("Checking sandboxes…"));
    expect(document.querySelector("#mcp-sandbox-select")).toBeNull();
    expect(button("Add to sandbox")).toBeUndefined();

    release();
    await waitFor(() => document.querySelector("#mcp-sandbox-select") !== null);
    expect(button("Add to sandbox")?.disabled).toBe(false);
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

    await openServer("filesystem");
    await clickButton("Add to sandbox");
    await waitFor(() => document.body.innerText.includes("Couldn’t add this server"));
    expect(document.body.innerText).toContain("cannot reach the sandbox daemon");
    expect(document.querySelector(".pane")).not.toBeNull();
    expect(button("Add to sandbox")?.disabled).toBe(false);

    await clickButton("Add to sandbox");
    await waitFor(() => attempts === 2);
    await waitFor(() => document.body.innerText.includes("Added filesystem to web."));
    expect(document.body.innerText).not.toContain("Couldn’t add this server");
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
    await clickButton("Remove");
    let dialog = await openDialog();
    expect(dialog.textContent).toContain("Remove notion?");
    expect(removed).toEqual([]);

    await clickButton("Cancel", dialog);
    await waitFor(() => document.querySelector("dialog[open]") === null);
    expect(removed).toEqual([]);
    expect(document.querySelector(".pane")?.getAttribute("aria-label")).toBe("notion");

    await clickButton("Remove");
    dialog = await openDialog();
    await clickButton("Remove server", dialog);
    await waitFor(() => removed.length === 1);
    expect(removed).toEqual(["notion"]);
    await waitFor(() => row("notion") === null);
    expect(row("linear")).not.toBeNull();
    expect(row("filesystem")).not.toBeNull();
    await waitFor(() => document.body.innerText.includes("notion removed."));
    await waitFor(() => button("Add server") === document.activeElement);
  }, 90_000);
});
