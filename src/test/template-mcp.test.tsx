/**
 * MCP registrations are chosen while saving a template, then loaded by name
 * when a new sandbox launches. These tests drive the real review step and the
 * template launch handoff through the mocked bridge: selections round-trip
 * through save and edit, a failed registration read never blocks a saved
 * selection, and the dashboard inspector shows what the new sandbox attached.
 */

import { afterEach, describe, expect, it } from "vite-plus/test";
import { act } from "react";
import App from "../App";
import type { SaveTemplateRequestDto, UpdateTemplateRequestDto } from "../domain/ipc/templates";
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

const detailValue = (label: string, root: ParentNode) => {
  for (const term of root.querySelectorAll<HTMLElement>("dt")) {
    if (term.textContent?.trim() === label) {
      return term.nextElementSibling?.textContent?.trim() ?? null;
    }
  }
  return null;
};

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

const openNewReview = async () => {
  await waitFor(() => document.querySelector(".provider-list") !== null);
  await waitFor(() => button("Next") !== undefined && !button("Next")!.disabled);
  await clickButton("Next");
  await waitFor(() => document.body.innerText.includes("Choose an agent or workload"));

  const shell = [
    ...document.querySelectorAll<HTMLLabelElement>(".catalog-panel label.option"),
  ].find((candidate) => candidate.querySelector(".option-title")?.textContent?.includes("shell"));
  await click(shell?.querySelector('input[type="radio"]'), "shell");
  await clickButton("Choose mixins");
  await waitFor(() => document.body.innerText.includes("Add optional tools"));
  await clickButton("Project details");
  await waitFor(() => document.body.innerText.includes("Bring your project"));
};

const openEditReview = async () => {
  await waitFor(() => document.body.innerText.includes("Add optional tools"));
  await clickButton("Project details");
  await waitFor(() => document.body.innerText.includes("Bring your project"));
};

const openTemplateLaunch = async () => {
  await waitFor(() => button("Templates") !== undefined);
  await clickButton("Templates");
  await waitFor(() => document.querySelector('[data-template-row="tpl-1"]') !== null);
  await click(document.querySelector('[data-template-row="tpl-1"]'), "Web app");
  await waitFor(() => document.querySelector('.pane[aria-label="Web app"]') !== null);
  await clickButton("Launch");
  await waitFor(() => document.querySelector("dialog[open]") !== null);
  await waitFor(() => document.body.innerText.includes("Launch Web app"));
};

describe("template MCP servers", () => {
  it("saves the servers chosen on the review step with matching lifecycle YAML", async () => {
    const mock = workflowSession();
    const savedRequest = captureRequest<SaveTemplateRequestDto>(mock, "save_template");
    mountNewWizard(mock);
    await openNewReview();

    await waitFor(() => mcpCheckbox("notion") !== null);
    expect(document.querySelector(".catalog-mcp .badge.pill")?.textContent?.trim()).toBe(
      "0 selected",
    );

    await setValue(inputFor("Name"), "notion-linear", "Name");
    await setValue(
      inputFor("Project folder"),
      "/home/user/projects/notion-linear",
      "Project folder",
    );
    await click(mcpCheckbox("notion"), "notion");
    await click(mcpCheckbox("linear"), "linear");
    await waitFor(
      () =>
        detailValue("MCP servers", document.querySelector(".catalog-review")!) === "notion, linear",
    );
    expect(document.querySelector(".catalog-mcp .badge.pill")?.textContent?.trim()).toBe(
      "2 selected",
    );

    const preview = document.querySelector<HTMLElement>(
      'pre[aria-label="Environment YAML preview"]',
    );
    expect(preview?.textContent).toContain("lifecycle:");
    expect(preview?.textContent).toContain("postCreate:");
    expect(preview?.textContent).toMatch(/(\$SBX_SANDBOX_NAME|%SBX_SANDBOX_NAME%)/);
    expect(preview?.textContent?.match(/Load MCP server tools/g) ?? []).toHaveLength(2);
    expect(preview?.textContent).toContain("notion");
    expect(preview?.textContent).toContain("linear");

    await waitFor(
      () => button("Save template") !== undefined && !button("Save template")!.disabled,
    );
    await clickButton("Save template");
    await waitFor(() => document.body.innerText.includes("Template saved"));

    expect(savedRequest()?.mcp_servers).toEqual(["notion", "linear"]);
    expect(detailValue("MCP servers", document.querySelector(".catalog-finished")!)).toBe(
      "notion, linear",
    );
    const savedYaml = document.querySelector<HTMLElement>('pre[aria-label="Saved template YAML"]');
    expect(savedYaml?.textContent?.match(/Load MCP server tools/g) ?? []).toHaveLength(2);
    expect(savedYaml?.textContent).toContain("notion");
    expect(savedYaml?.textContent).toContain("linear");
  }, 90_000);

  it("prefills a saved template's servers and lets the edit add and remove them", async () => {
    const mock = workflowSession();
    const updatedRequest = captureRequest<UpdateTemplateRequestDto>(mock, "update_template");
    mountEditWizard(mock);
    await openEditReview();

    await waitFor(() => mcpCheckbox("notion") !== null);
    expect(mcpCheckbox("notion")?.checked).toBe(true);
    expect(mcpCheckbox("linear")?.checked).toBe(false);
    expect(detailValue("MCP servers", document.querySelector(".catalog-review")!)).toBe("notion");
    // The fixture's display name contains a space; give it a saveable name.
    await setValue(inputFor("Name"), "web-app", "Name");

    await click(mcpCheckbox("linear"), "linear");
    await waitFor(
      () =>
        detailValue("MCP servers", document.querySelector(".catalog-review")!) === "notion, linear",
    );
    expect(mcpCheckbox("linear")?.checked).toBe(true);

    await click(mcpCheckbox("notion"), "notion");
    await waitFor(
      () => detailValue("MCP servers", document.querySelector(".catalog-review")!) === "linear",
    );
    expect(mcpCheckbox("notion")?.checked).toBe(false);
    expect(document.querySelector(".catalog-mcp .badge.pill")?.textContent?.trim()).toBe(
      "1 selected",
    );

    await clickButton("Update template");
    await waitFor(() => document.body.innerText.includes("Template updated"));

    expect(updatedRequest()?.mcp_servers).toEqual(["linear"]);
    expect(detailValue("MCP servers", document.querySelector(".catalog-finished")!)).toBe("linear");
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
    await openEditReview();

    await waitFor(
      () =>
        document
          .querySelector(".catalog-mcp")
          ?.textContent?.includes("Saved selections can still be removed") ?? false,
    );
    expect(document.querySelector(".catalog-mcp")?.textContent).toContain(
      "Registration could not be checked.",
    );
    expect(mcpCheckbox("notion")?.checked).toBe(true);
    expect(document.querySelector(".catalog-page .banner.error")).toBeNull();
    expect(button("Try again")).toBeDefined();
    expect(button("Update template")?.disabled).toBe(false);
    await setValue(inputFor("Name"), "web-app", "Name");

    await click(mcpCheckbox("notion"), "notion");
    await waitFor(
      () => detailValue("MCP servers", document.querySelector(".catalog-review")!) === "None",
    );
    expect(mcpCheckbox("notion")).toBeNull();

    await clickButton("Update template");
    await waitFor(() => document.body.innerText.includes("Template updated"));

    expect(updatedRequest()?.mcp_servers).toEqual([]);
    expect(detailValue("MCP servers", document.querySelector(".catalog-finished")!)).toBe("None");
  }, 90_000);

  it("explains the empty state when no servers are registered", async () => {
    const mock = workflowSession();
    const savedRequest = captureRequest<SaveTemplateRequestDto>(mock, "save_template");
    mock.handle("mcp_servers", () => []);
    mountNewWizard(mock);
    await openNewReview();

    await waitFor(
      () =>
        document
          .querySelector(".catalog-mcp")
          ?.textContent?.includes("No MCP servers are registered on this computer.") ?? false,
    );
    expect(document.querySelectorAll(".catalog-mcp input[type='checkbox']")).toHaveLength(0);
    expect(document.querySelector(".catalog-mcp .badge.pill")?.textContent?.trim()).toBe(
      "0 selected",
    );
    expect(detailValue("MCP servers", document.querySelector(".catalog-review")!)).toBe("None");

    await setValue(inputFor("Name"), "no-mcp", "Name");
    await setValue(inputFor("Project folder"), "/home/user/projects/no-mcp", "Project folder");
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
      () => button("Launch sandbox") !== undefined && !button("Launch sandbox")!.disabled,
    );
    await clickButton("Launch sandbox");
    await waitFor(() => document.body.innerText.includes("Launched fresh"));
    await clickButton("View sandbox");

    await waitFor(() => document.querySelector(".inspector h2")?.textContent === "fresh");
    await waitFor(() => document.querySelector('[data-sandbox-mcp="notion"]') !== null);
    const attached = [...document.querySelectorAll("[data-sandbox-mcp]")].map((element) =>
      element.getAttribute("data-sandbox-mcp"),
    );
    expect(attached).toEqual(["notion"]);
    expect(document.querySelector(".insmcp-count")?.textContent?.trim()).toBe("1 attached");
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
    await clickButton("Launch sandbox");
    await waitFor(() => document.body.innerText.includes("Resumed web"));
    await clickButton("View sandbox");

    await waitFor(() => document.querySelector(".inspector h2")?.textContent === "web");
    await waitFor(() => document.querySelector(".insmcp-state") !== null);
    expect(document.body.innerText).toContain("No MCP servers attached.");
    expect(document.querySelectorAll("[data-sandbox-mcp]")).toHaveLength(0);
    expect(await inspectSandboxMcp("web")).toEqual({ mode: "dynamic", servers: [] });
  }, 90_000);
});
