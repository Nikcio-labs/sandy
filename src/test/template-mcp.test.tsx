/** MCP registrations are chosen on the wizard's MCP servers step, then loaded by name when a new sandbox launches. These tests drive the real wizard step, the review step, and the template launch handoff through the mocked bridge: selections round-trip through save and edit, a failed registration read never blocks a saved selection, and the dashboard inspector shows what the new sandbox attached. */

import { afterEach, describe, expect, it } from "vite-plus/test";
import { act } from "react";
import App from "../App";
import type { SaveTemplateRequestDto, UpdateTemplateRequestDto } from "../domain/ipc/templates";
import type { McpInputDto } from "../domain/ipc/mcp";
import { inspectSandboxMcp, unloadMcpServer } from "../domain/mcp";
import CreatePage from "../features/create/components/CreatePage";
import { installTauri, mountApp, type Mounted } from "./mount";
import { sandboxHandlers } from "./mode/sandboxes";
import { workflowHandlers } from "./mode/workflows";
import type { TauriMock } from "./tauri-mock";
import { settle, waitFor } from "./wait";

let mounted: Mounted | null = null;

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

const clickButton = (label: string, root?: ParentNode) => click(button(label, root), label);

/** Resolve a label's control, whether the input sits inside the label or beside it. */
const inputFor = (labelText: string) => {
  const label = [...document.querySelectorAll<HTMLLabelElement>("label")].find((candidate) =>
    candidate.textContent?.includes(labelText),
  );
  if (!label) return null;
  const id = label.getAttribute("for");
  return (
    id ? document.getElementById(id) : label.querySelector("input")
  ) as HTMLInputElement | null;
};

const setValue = async (control: HTMLInputElement | null, value: string, label: string) => {
  expect(control, `no field labelled ${label}`).toBeDefined();
  const element = control!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(element, value);
    element.dispatchEvent(new Event("input", { bubbles: true }));
    await settle(20);
  });
};

const mcpOption = (name: string) =>
  [...document.querySelectorAll<HTMLLabelElement>(".catalog-mcp label.option")].find(
    (candidate) => candidate.querySelector(".option-title")?.textContent?.trim() === name,
  ) ?? null;

const mcpCheckbox = (name: string) =>
  mcpOption(name)?.querySelector<HTMLInputElement>('input[type="checkbox"]') ?? null;

const captureRequest = <T,>(mock: TauriMock, command: string): (() => T | null) => {
  let request: T | null = null;
  const handler = mock.handlers.get(command);
  if (!handler) throw new Error(`No ${command} handler installed.`);
  mock.handle(command, (args) => {
    request = args.request as T;
    return handler(args);
  });
  return () => request;
};

/** Stateful workflow fixtures: templates, launches, and sandbox MCP attachments. */
const workflowSession = () => {
  const mock = installTauri();
  const sandboxes = sandboxHandlers(mock, "ready");
  workflowHandlers(mock, sandboxes);
  return mock;
};

const mountNewWizard = (mock: TauriMock) => {
  mounted = mountApp(<CreatePage creatingTemplate onClose={() => {}} />, mock);
};

const mountEditWizard = (mock: TauriMock) => {
  mounted = mountApp(<CreatePage templateId="tpl-1" onClose={() => {}} />, mock);
};

const openNewMcp = async () => {
  await waitFor(() => document.querySelector(".provider-list") !== null);
  await waitFor(() => button("Next") !== undefined && !button("Next")!.disabled);
  await clickButton("Next");
  await waitFor(() => document.body.innerText.includes("Choose an agent or workload"));

  const shell = [
    ...document.querySelectorAll<HTMLLabelElement>(".catalog-panel label.option"),
  ].find((candidate) => candidate.querySelector(".option-title")?.textContent?.includes("shell"));
  await click(shell?.querySelector('input[type="radio"]'), "shell");
  await clickButton("Choose tools");
  await openMcpFromTools();
};

const openMcpFromTools = async () => {
  await waitFor(() => document.querySelector(".tools-step") !== null);
  await clickButton("Choose MCP servers");
  await waitFor(() => document.querySelector(".mcp-step") !== null);
};

const openTemplateLaunch = async () => {
  await waitFor(() => button("Templates") !== undefined);
  await clickButton("Templates");
  await waitFor(() => document.querySelector('[data-template-row="tpl-1"]') !== null);
  await click(document.querySelector('[data-template-row="tpl-1"]'), "Web app");
  await waitFor(() => document.querySelector('.pane[aria-label="Web app"]') !== null);
  await clickButton("Launch");
  await waitFor(() => document.querySelector(".launch-page") !== null);
  await waitFor(() => document.body.innerText.includes("Sandbox name"));
};

describe("template MCP servers", () => {
  it("focuses Name when adding a catalog server from the template wizard", async () => {
    const mock = workflowSession();
    mountNewWizard(mock);
    await openNewMcp();
    await clickButton("Browse catalog");
    await waitFor(() => document.querySelector("dialog[open]") !== null);
    const catalog = document.querySelector<HTMLDialogElement>("dialog[open]")!;
    const search = catalog.querySelector<HTMLInputElement>('input[aria-label="Search catalog"]');
    await waitFor(() => document.activeElement === search);
    expect(document.activeElement).toBe(search);
    await clickButton("Sentry", catalog);
    await waitFor(() => document.querySelector("dialog[open]") !== null);
    await waitFor(() => document.activeElement === inputFor("Name"));
    expect(document.activeElement).toBe(inputFor("Name"));
  });

  it("adds a catalog server without submitting the wizard or putting credentials in YAML", async () => {
    const mock = workflowSession();
    const savedRequest = captureRequest<SaveTemplateRequestDto>(mock, "save_template");
    const add = mock.handlers.get("add_mcp_server")!;
    const registrations: McpInputDto[] = [];
    mock.handle("add_mcp_server", (args) => {
      registrations.push(args.input as McpInputDto);
      return add(args);
    });
    mountNewWizard(mock);
    await openNewMcp();
    await clickButton("Browse catalog");
    await clickButton("GitHub", document.querySelector("dialog")!);
    await clickButton("Add & select");
    expect(registrations).toHaveLength(0);
    const token = inputFor("Personal access token");
    expect(token?.type).toBe("password");
    await setValue(token, "synthetic-token", "Personal access token");
    await click(document.querySelector("dialog summary"), "GitHub settings");
    await setValue(inputFor("Toolsets"), "repos,issues", "Toolsets");
    await clickButton("Add & select");
    await waitFor(() => mcpCheckbox("github")?.checked === true);
    expect(savedRequest()).toBeNull();
    expect(registrations).toMatchObject([
      {
        command: "docker",
        env: [
          { key: "GITHUB_PERSONAL_ACCESS_TOKEN", value: "synthetic-token" },
          { key: "GITHUB_TOOLSETS", value: "repos,issues" },
        ],
      },
    ]);
    expect(registrations[0].args.join(" ")).not.toContain("synthetic-token");
    expect(registrations[0].args.join(" ")).toContain("-e GITHUB_TOOLSETS");
    await clickButton("Review template");
    await waitFor(() => document.querySelector(".review-step") !== null);
    await setValue(inputFor("Template name"), "with-github", "Template name");
    await clickButton("Save template");
    await waitFor(() => document.body.innerText.includes("Template saved"));
    expect(savedRequest()?.mcp_servers).toEqual(["github"]);
    expect(JSON.stringify(savedRequest())).not.toContain("synthetic-token");
    const yaml = document.querySelector('pre[aria-label="Saved template YAML"]')?.textContent;
    expect(yaml).toContain("sbx mcp load");
    expect(yaml).not.toContain("synthetic-token");
    expect(yaml).not.toContain("GITHUB_PERSONAL_ACCESS_TOKEN");
    expect(yaml).not.toContain("repos,issues");
  });

  it("blocks invalid local folder and variable values from the wizard catalog", async () => {
    const mock = workflowSession();
    const add = mock.handlers.get("add_mcp_server")!;
    const registrations: McpInputDto[] = [];
    mock.handle("add_mcp_server", (args) => {
      registrations.push(args.input as McpInputDto);
      return add(args);
    });
    mountNewWizard(mock);
    await openNewMcp();
    await clickButton("Browse catalog");
    await waitFor(() => document.querySelector("dialog[open]") !== null);
    await clickButton("Custom server", document.querySelector("dialog")!);
    await waitFor(() => document.querySelector("dialog .options") !== null);
    const local = [
      ...document.querySelectorAll<HTMLLabelElement>("dialog label.option"),
    ].find((candidate) => candidate.textContent?.includes("Local app"));
    await click(local?.querySelector("input"), "Local app");
    await waitFor(() => inputFor("Program") !== null);
    await setValue(inputFor("Name"), "wizard-local", "Name");
    await setValue(inputFor("Program"), "/usr/local/bin/local-tool", "Program");
    await setValue(inputFor("Folder"), "relative/wizard", "Folder");
    await clickButton("Add variable", document.querySelector("dialog")!);
    await waitFor(() => document.querySelectorAll(".mcp-envrow input").length >= 1);
    await setValue(inputFor("Environment variable name, row 1"), "WIZARD_EMPTY", "Variable");

    await clickButton("Add & select", document.querySelector("dialog")!);
    expect(registrations).toHaveLength(0);
    expect(document.querySelector("dialog[open]")?.textContent).toContain(
      "Enter an absolute folder path.",
    );
    expect(document.activeElement).toBe(inputFor("Folder"));

    await setValue(inputFor("Folder"), "/tmp/wizard", "Folder");
    await clickButton("Add & select", document.querySelector("dialog")!);
    expect(registrations).toHaveLength(0);
    expect(document.querySelector("dialog[open]")?.textContent).toContain(
      "Enter a value, or remove this row.",
    );
    expect(document.activeElement).toBe(inputFor("Environment variable value, row 1"));

    await setValue(inputFor("Environment variable value, row 1"), "present", "Variable value");
    await clickButton("Add & select", document.querySelector("dialog")!);
    await waitFor(() => registrations.length === 1);
    expect(registrations[0]).toMatchObject({
      name: "wizard-local",
      kind: "command",
      dir: "/tmp/wizard",
      env: [{ key: "WIZARD_EMPTY", value: "present" }],
    });
    await waitFor(() => mcpCheckbox("wizard-local")?.checked === true);
  }, 90_000);

  it("saves the servers chosen on the MCP step with matching lifecycle YAML", async () => {
    const mock = workflowSession();
    const savedRequest = captureRequest<SaveTemplateRequestDto>(mock, "save_template");
    mountNewWizard(mock);
    await openNewMcp();

    expect(document.querySelector(".panehead .pane-title")?.textContent).toBe(
      "Choose MCP servers",
    );
    expect(document.querySelector(".review-step")).toBeNull();
    await waitFor(() => mcpCheckbox("notion") !== null);
    expect(document.querySelector(".catalog-mcp .badge")?.textContent?.trim()).toBe("0 selected");

    await click(mcpCheckbox("notion"), "notion");
    await click(mcpCheckbox("linear"), "linear");
    expect(document.querySelector(".catalog-mcp .badge")?.textContent?.trim()).toBe("2 selected");

    await clickButton("Review template");
    await waitFor(() => document.querySelector(".review-step") !== null);
    expect(document.querySelector(".review-step .catalog-mcp")).toBeNull();
    await setValue(inputFor("Template name"), "notion-linear", "Template name");

    await clickButton("Advanced");
    const preview = document.querySelector<HTMLElement>(
      'pre[aria-label="Environment YAML preview"]',
    );
    expect(preview?.textContent).toContain("lifecycle:");
    expect(preview?.textContent).toContain("postCreate:");
    expect(preview?.textContent).toMatch(/(\$SBX_SANDBOX_NAME|%SBX_SANDBOX_NAME%)/);
    expect(preview?.textContent?.match(/Load MCP server tools/g) ?? []).toHaveLength(2);
    expect(preview?.textContent).toContain("notion");
    expect(preview?.textContent).toContain("linear");
    await clickButton("Close advanced options");

    await waitFor(
      () => button("Save template") !== undefined && !button("Save template")!.disabled,
    );
    await clickButton("Save template");
    await waitFor(() => document.body.innerText.includes("Template saved"));

    expect(savedRequest()?.mcp_servers).toEqual(["notion", "linear"]);
    expect(document.body.innerText).toContain("MCP servers: notion, linear");
    const savedYaml = document.querySelector<HTMLElement>('pre[aria-label="Saved template YAML"]');
    expect(savedYaml?.tabIndex).toBe(0);
    expect(savedYaml?.textContent?.match(/Load MCP server tools/g) ?? []).toHaveLength(2);
    expect(savedYaml?.textContent).toContain("notion");
    expect(savedYaml?.textContent).toContain("linear");
  }, 90_000);

  it("prefills a saved template's servers and lets the edit add and remove them", async () => {
    const mock = workflowSession();
    const updatedRequest = captureRequest<UpdateTemplateRequestDto>(mock, "update_template");
    mountEditWizard(mock);
    await openMcpFromTools();

    await waitFor(() => mcpCheckbox("notion") !== null);
    expect(mcpCheckbox("notion")?.checked).toBe(true);
    expect(mcpCheckbox("linear")?.checked).toBe(false);

    await click(mcpCheckbox("linear"), "linear");
    expect(mcpCheckbox("linear")?.checked).toBe(true);

    await click(mcpCheckbox("notion"), "notion");
    expect(mcpCheckbox("notion")?.checked).toBe(false);
    expect(document.querySelector(".catalog-mcp .badge")?.textContent?.trim()).toBe("1 selected");

    await clickButton("Review template");
    await waitFor(() => document.querySelector(".review-step") !== null);
    // The fixture's display name contains a space; give it a saveable name.
    await setValue(inputFor("Template name"), "web-app", "Template name");
    await clickButton("Update template");
    await waitFor(() => document.body.innerText.includes("Template updated"));

    expect(updatedRequest()?.mcp_servers).toEqual(["linear"]);
    expect(document.body.innerText).toContain("MCP servers: linear");
    const savedYaml = document.querySelector<HTMLElement>('pre[aria-label="Saved template YAML"]');
    expect(savedYaml?.textContent).toContain("linear");
    expect(savedYaml?.textContent).not.toContain("notion");
  }, 90_000);

  it("keeps a saved selection removable when the registered list fails, without blocking", async () => {
    const mock = workflowSession();
    const updatedRequest = captureRequest<UpdateTemplateRequestDto>(mock, "update_template");
    mock.handle("mcp_servers", () => {
      throw new Error("MCP registry unavailable");
    });
    mountEditWizard(mock);
    await openMcpFromTools();

    await waitFor(
      () =>
        document
          .querySelector(".catalog-mcp")
          ?.textContent?.includes("Saved choices can still be removed") ?? false,
    );
    expect(document.querySelector(".catalog-mcp")?.textContent).toContain(
      "Can’t check this server.",
    );
    expect(mcpCheckbox("notion")?.checked).toBe(true);
    expect(button("Try again")).toBeDefined();

    await click(mcpCheckbox("notion"), "notion");
    expect(mcpCheckbox("notion")).toBeNull();

    await clickButton("Review template");
    await waitFor(() => document.querySelector(".review-step") !== null);
    await setValue(inputFor("Template name"), "web-app", "Template name");
    expect(button("Update template")?.disabled).toBe(false);
    await clickButton("Update template");
    await waitFor(() => document.body.innerText.includes("Template updated"));

    expect(updatedRequest()?.mcp_servers).toEqual([]);
    expect(document.body.innerText).not.toContain("MCP servers:");
  }, 90_000);

  it("explains the empty state when no servers are registered", async () => {
    const mock = workflowSession();
    const savedRequest = captureRequest<SaveTemplateRequestDto>(mock, "save_template");
    mock.handle("mcp_servers", () => []);
    mountNewWizard(mock);
    await openNewMcp();

    await waitFor(
      () =>
        document
          .querySelector(".catalog-mcp")
          ?.textContent?.includes("No servers on this computer yet.") ?? false,
    );
    expect(document.querySelectorAll(".catalog-mcp input[type='checkbox']")).toHaveLength(0);
    expect(document.querySelector(".catalog-mcp .badge")?.textContent?.trim()).toBe("0 selected");
    await clickButton("Review template");
    await waitFor(() => document.querySelector(".review-step") !== null);
    await setValue(inputFor("Template name"), "no-mcp", "Template name");
    expect(button("Save template")?.disabled).toBe(false);
    await clickButton("Save template");
    await waitFor(() => document.body.innerText.includes("Template saved"));
    expect(savedRequest()?.mcp_servers).toEqual([]);
  }, 90_000);

  it("shows a new sandbox's template-attached servers in the dashboard inspector", async () => {
    const mock = workflowSession();
    mounted = mountApp(<App />, mock);
    await openTemplateLaunch();

    await setValue(inputFor("Sandbox name"), "fresh", "Sandbox name");
    await waitFor(
      () => button("Continue to secrets") !== undefined && !button("Continue to secrets")!.disabled,
    );
    await clickButton("Continue to secrets");
    await waitFor(
      () => button("Launch sandbox") !== undefined && !button("Launch sandbox")!.disabled,
    );
    await clickButton("Launch sandbox");
    await waitFor(() => document.body.innerText.includes("Sandbox launched"));
    expect(document.body.innerText).toContain("fresh is ready in your sandboxes.");
    await clickButton("View sandbox");

    await waitFor(() => document.querySelector(".inspector h2")?.textContent === "fresh");
    await waitFor(() => document.querySelector('[data-sandbox-mcp="notion"]') !== null);
    const attached = [...document.querySelectorAll("[data-sandbox-mcp]")].map((element) =>
      element.getAttribute("data-sandbox-mcp"),
    );
    expect(attached).toEqual(["notion"]);
    expect(await inspectSandboxMcp("fresh")).toEqual({ mode: "dynamic", servers: ["notion"] });
  }, 90_000);

  it("resumes an existing sandbox without applying the template's servers", async () => {
    const mock = workflowSession();
    await unloadMcpServer("notion", "web");
    expect(await inspectSandboxMcp("web")).toEqual({ mode: "dynamic", servers: [] });
    mounted = mountApp(<App />, mock);
    await openTemplateLaunch();

    await setValue(inputFor("Sandbox name"), "web", "Sandbox name");
    await waitFor(() => document.body.innerText.includes("Resume web"));
    await clickButton("Resume sandbox");
    await waitFor(() => document.body.innerText.includes("Sandbox resumed"));
    expect(document.body.innerText).toContain("web is running again.");
    await clickButton("View sandbox");

    await waitFor(() => document.querySelector(".inspector h2")?.textContent === "web");
    await waitFor(() => document.querySelector(".insmcp-state") !== null);
    expect(document.body.innerText).toContain("No servers added.");
    expect(document.querySelectorAll("[data-sandbox-mcp]")).toHaveLength(0);
    expect(await inspectSandboxMcp("web")).toEqual({ mode: "dynamic", servers: [] });
  }, 90_000);
});
