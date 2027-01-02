/** Failed launches must keep the console clear of the pinned action bar at the supported 600x480 minimum window, so every diagnostic line and recovery control stays reachable. */

import { afterEach, describe, expect, it } from "vite-plus/test";
import { act } from "react";
import type { ReactElement } from "react";
import { page } from "vite-plus/test/browser";
import type { SavedTemplate, TemplateCredential } from "../domain/templates";
import type { LaunchProgressDto, SavedTemplateDto } from "../domain/ipc/templates";
import type { KitOptionDto } from "../domain/ipc/catalog";
import type { SecretListDto } from "../domain/ipc/secrets";
import { LaunchPage } from "../features/templates/components/LaunchPage";
import CreatePage from "../features/create/components/CreatePage";
import { BUILTIN_AGENT_CREDENTIALS } from "./fixtureCatalog";
import { desktopViewport, installTauri, mountApp, type Mounted } from "./mount";
import { settle, waitFor } from "./wait";

type ProgressChannel = { onmessage?: (progress: LaunchProgressDto) => void };

const LONG_ERROR = [
  "sbx exited with code 1: failed to pull image ghcr.io/example/very-long-image-name:latest because the registry returned 401 Unauthorized for the requested repository.",
  "detail: no credential helper is configured on this computer; check Docker config and retry.",
  "hint: run `sbx login` or configure a registry secret for ghcr.io, then launch again.",
].join("\n");

const SHORT_ERROR = "offline";
const OUTPUT_LINES = 60;

const template: SavedTemplate = {
  id: "tpl-web",
  name: "web-app",
  path: "/home/user/.local/share/sandy/templates/web-app.yaml",
  agent: "claude-code",
  workspace: "/home/user/projects/web",
  workspaceClone: false,
  additionalWorkspaces: [],
  kitVersion: 2,
  content: 'schemaVersion: "1"\nname: web-app\nagent: claude-code',
};

const savedDto: SavedTemplateDto = {
  id: template.id,
  name: template.name,
  path: template.path,
  agent: template.agent,
  workspace: template.workspace,
  kit_version: template.kitVersion,
  content: template.content,
};

const agentDto: KitOptionDto = {
  id: "kit:claude-code",
  name: "Claude Code",
  description: "",
  source: "kits/claude-code",
  schema_version: 2,
  kind: "agent",
  provider_id: "nikcio-docker-sandboxing",
  required_agent: null,
  reference: "v1.2.0",
  arguments: [],
};

const credential: TemplateCredential = {
  service: "anthropic",
  label: "Anthropic access",
  description: "Anthropic API access",
  required: false,
  envVar: "ANTHROPIC_API_KEY",
  supportsOauth: true,
  sources: ["claude"],
  fromMixin: false,
  definedInTemplate: false,
};

const savedWithCreds: SavedTemplateDto = {
  ...savedDto,
  id: "tpl-claude",
  name: "claude-dev",
  agent: "claude",
  workspace: "",
  kit_version: 3,
  credentials: [
    {
      service: credential.service,
      label: credential.label,
      description: credential.description,
      required: credential.required,
      env_var: credential.envVar,
      supports_oauth: credential.supportsOauth,
      sources: credential.sources,
      from_mixin: credential.fromMixin,
      defined_in_template: credential.definedInTemplate,
    },
  ],
  content: 'schemaVersion: "1"\nname: claude-dev\nagent: claude\n',
};

const emptySecrets = (): SecretListDto => ({
  secrets: [],
  customSecrets: [],
  shadowedServices: [],
  envOnlyCount: 0,
});

const agentButtonName = (label: string) => {
  const accessibleName = (candidate: HTMLButtonElement) =>
    candidate.getAttribute("aria-label") ?? candidate.textContent ?? "";
  const buttons = [...document.querySelectorAll<HTMLButtonElement>("button")];
  const exact = buttons.find((candidate) => accessibleName(candidate).trim() === label);
  return (
    exact ??
    buttons.find((candidate) => accessibleName(candidate).includes(label))
  );
};

const clickButton = async (label: string) => {
  await waitFor(() => {
    const button = agentButtonName(label);
    return button !== undefined && !button.disabled;
  });
  const button = agentButtonName(label)!;
  expect(button, `no button labelled ${label}`).toBeDefined();
  await act(async () => {
    button.click();
    await settle(40);
  });
};

const rect = (element: Element) => element.getBoundingClientRect();

const consoleElement = (rootSelector: string) => {
  const element = document.querySelector<HTMLPreElement>(`${rootSelector} .console`);
  expect(element, `missing console under ${rootSelector}`).not.toBeNull();
  return element as HTMLPreElement;
};

const actionbarElement = (rootSelector: string) => {
  const element = document.querySelector<HTMLElement>(`${rootSelector} .actionbar`);
  expect(element, `missing actionbar under ${rootSelector}`).not.toBeNull();
  return element as HTMLElement;
};

const assertNoConsoleOverlap = (rootSelector: string) => {
  const consoleBox = rect(consoleElement(rootSelector));
  const actionbarBox = rect(actionbarElement(rootSelector));
  const overlap = Math.max(
    0,
    Math.min(consoleBox.bottom, actionbarBox.bottom) - Math.max(consoleBox.top, actionbarBox.top),
  );
  expect(overlap, "actionbar overlaps the console").toBeLessThanOrEqual(0.5);
  expect(consoleBox.top).toBeGreaterThanOrEqual(0);
  expect(consoleBox.bottom).toBeLessThanOrEqual(actionbarBox.top + 0.5);
  expect(actionbarBox.top).toBeGreaterThanOrEqual(0);
  expect(actionbarBox.bottom).toBeLessThanOrEqual(window.innerHeight + 0.5);
  const hit = document.elementFromPoint(
    Math.min(window.innerWidth - 1, consoleBox.left + consoleBox.width / 2),
    Math.min(window.innerHeight - 1, consoleBox.bottom - 4),
  );
  expect(hit, "console bottom is covered").not.toBeNull();
  expect(consoleElement(rootSelector).contains(hit) || hit === consoleElement(rootSelector)).toBe(
    true,
  );
  return { consoleBox, actionbarBox };
};

const assertButtonUsable = (label: string) => {
  const button = agentButtonName(label);
  expect(button, `missing ${label}`).not.toBeNull();
  expect(button!.disabled).toBe(false);
  const box = rect(button!);
  expect(box.top).toBeGreaterThanOrEqual(0);
  expect(box.bottom).toBeLessThanOrEqual(window.innerHeight + 0.5);
  const hit = document.elementFromPoint(
    Math.min(window.innerWidth - 1, Math.max(1, box.left + box.width / 2)),
    Math.min(window.innerHeight - 1, Math.max(1, box.top + box.height / 2)),
  );
  expect(hit, `${label} is covered`).not.toBeNull();
  expect(button === hit || button!.contains(hit)).toBe(true);
};

const assertTailReachable = (rootSelector: string) => {
  const pre = consoleElement(rootSelector);
  expect(pre.scrollHeight).toBeGreaterThan(pre.clientHeight);
  pre.scrollTop = pre.scrollHeight;
  const box = rect(pre);
  const actionbarBox = rect(actionbarElement(rootSelector));
  expect(pre.scrollTop).toBeGreaterThan(0);
  expect(pre.scrollTop + pre.clientHeight).toBeGreaterThanOrEqual(pre.scrollHeight - 1.5);

  const text = pre.firstChild;
  expect(text, "console text missing").not.toBeNull();
  const content = text!.textContent ?? "";
  const range = document.createRange();
  range.setStart(text!, Math.max(0, content.length - 6));
  range.setEnd(text!, content.length);
  const lastLine = range.getBoundingClientRect();
  expect(lastLine.top).toBeGreaterThanOrEqual(box.top);
  expect(lastLine.bottom).toBeLessThanOrEqual(box.bottom + 0.5);
  expect(lastLine.bottom).toBeLessThanOrEqual(actionbarBox.top + 0.5);
  const hit = document.elementFromPoint(
    Math.min(window.innerWidth - 1, Math.max(1, lastLine.left + 4)),
    Math.min(window.innerHeight - 1, Math.max(1, lastLine.top + lastLine.height / 2)),
  );
  expect(hit, "last diagnostic line is covered").not.toBeNull();
  expect(pre === hit || pre.contains(hit)).toBe(true);
};

const rejectWithDiagnostics = (
  mock: ReturnType<typeof installTauri>,
  error: string,
  lineCount = OUTPUT_LINES,
) => {
  mock.handle("launch_template", (args) => {
    const channel = args.onProgress as ProgressChannel | undefined;
    channel?.onmessage?.({ kind: "creating" });
    for (let i = 1; i <= lineCount; i += 1) {
      channel?.onmessage?.({ kind: "output", text: `line ${i}: diagnostic output from the failed launch` });
    }
    throw new Error(error);
  });
};

const mounted: Mounted[] = [];

const mountInShell = (element: ReactElement, mock: ReturnType<typeof installTauri>) => {
  const view = mountApp(
    <div className="shell flex h-dvh flex-col overflow-hidden">
      <div className="titlebar shrink-0" />
      <div className="app flex min-h-0 flex-1">
        <div className="rail shrink-0" />
        <main className="main flex min-h-0 min-w-0 flex-1 flex-col" id="main-content" tabIndex={-1}>
          <div className="pane-open flex min-h-0 flex-1 flex-col">{element}</div>
        </main>
      </div>
    </div>,
    mock,
  );
  mounted.push(view);
  return view;
};

const setViewport = async (width: number, height: number) => {
  await act(async () => {
    await page.viewport(width, height);
    await settle(20);
  });
};

const mountCreateFailure = async ({
  dto,
  agent,
  error,
  credentials = false,
}: {
  dto: SavedTemplateDto;
  agent: KitOptionDto;
  error: string;
  credentials?: boolean;
}) => {
  const mock = installTauri();
  mock.handle("sandboxes", () => []);
  mock.handle("list_secrets", () => emptySecrets());
  mock.handle("read_template_details", () => ({
    template: dto,
    agent,
    mixins: [],
    arguments: {},
  }));
  mock.handle("get_providers", () => []);
  mock.handle("discover_kits", () => ({ kits: [agent], warnings: [] }));
  mock.handle("update_template", () => dto);
  rejectWithDiagnostics(mock, error);
  mountInShell(
    <CreatePage templateId={dto.id} onClose={() => {}} onLaunched={() => {}} />,
    mock,
  );

  await waitFor(() => document.body.textContent?.includes("Choose an agent or workload") ?? false);
  await clickButton("Choose tools");
  await clickButton("Choose MCP servers");
  await clickButton("Review template");
  await clickButton("Update & launch");
  if (credentials) {
    await waitFor(() => document.querySelector("h1")?.textContent === "Configure secrets");
    await clickButton("Launch sandbox");
  }
  await waitFor(() => document.querySelector(".wizard-stage .banner.error") !== null);
  await act(async () => {
    await settle(80);
  });
};

const mountTemplateFailure = async (error: string) => {
  const mock = installTauri();
  mock.handle("sandboxes", () => []);
  rejectWithDiagnostics(mock, error);
  mountInShell(
    <LaunchPage template={template} onLaunched={() => {}} onClose={() => {}} />,
    mock,
  );
  await waitFor(() => agentButtonName("Launch sandbox") !== undefined);
  await clickButton("Launch sandbox");
  await waitFor(() => document.querySelector(".launch-page .banner.error") !== null);
  await act(async () => {
    await settle(80);
  });
};

afterEach(async () => {
  for (const instance of mounted.splice(0)) instance.unmount();
  await desktopViewport();
});

describe("failed launch layout", () => {
  it("keeps a short failed launch console above the action bar at 600x480", async () => {
    await setViewport(600, 480);
    await mountCreateFailure({ dto: savedDto, agent: agentDto, error: SHORT_ERROR });

    assertNoConsoleOverlap(".catalog-finished-launch");
    assertTailReachable(".catalog-finished-launch");
    assertButtonUsable("Retry launch");
    assertButtonUsable("Done");
  }, 90_000);

  it("keeps a long multi-line failed launch scrollable and its controls usable at 600x480", async () => {
    await setViewport(600, 480);
    const claudeAgent: KitOptionDto = {
      id: "builtin:claude",
      name: "claude",
      description: "Built-in claude agent (v3)",
      source: "claude",
      schema_version: 3,
      kind: "workload",
      provider_id: "builtin",
      required_agent: null,
      reference: null,
      arguments: [],
      credentials: BUILTIN_AGENT_CREDENTIALS.claude,
    };
    await mountCreateFailure({
      dto: savedWithCreds,
      agent: claudeAgent,
      error: LONG_ERROR,
      credentials: true,
    });

    const { consoleBox } = assertNoConsoleOverlap(".catalog-finished-launch");
    expect(consoleBox.height).toBeGreaterThanOrEqual(60);
    assertTailReachable(".catalog-finished-launch");
    assertButtonUsable("Configure secrets");
    assertButtonUsable("Retry launch");
    assertButtonUsable("Done");

    // The banner yields space on compact windows and stays keyboard-scrollable.
    const banner = document.querySelector<HTMLElement>(".wizard-stage .banner.error")!;
    expect(banner.tabIndex).toBe(0);
    expect(banner.scrollHeight).toBeGreaterThan(banner.clientHeight);
  }, 90_000);

  it("fills the remaining pane height with the console on a tall window", async () => {
    await setViewport(850, 820);
    await mountCreateFailure({ dto: savedDto, agent: agentDto, error: LONG_ERROR });

    const { consoleBox, actionbarBox } = assertNoConsoleOverlap(".catalog-finished-launch");
    expect(consoleBox.height).toBeGreaterThan(300);
    expect(Math.abs(actionbarBox.bottom - 820)).toBeLessThanOrEqual(1);
    const banner = document.querySelector<HTMLElement>(".wizard-stage .banner.error")!;
    expect(banner.scrollHeight).toBeLessThanOrEqual(banner.clientHeight);
    assertTailReachable(".catalog-finished-launch");
  }, 90_000);

  it("keeps the Templates launch failure console reachable above its action bar at 600x480", async () => {
    await setViewport(600, 480);
    await mountTemplateFailure(LONG_ERROR);

    const stage = document.querySelector<HTMLElement>(".launch-stage")!;
    stage.scrollTop = stage.scrollHeight;
    await act(async () => {
      await settle(40);
    });

    assertNoConsoleOverlap(".launch-panel");
    assertTailReachable(".launch-panel");
    assertButtonUsable("Back");
    assertButtonUsable("Cancel");
    assertButtonUsable("Retry launch");
  }, 90_000);
});
