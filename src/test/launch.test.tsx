/**
 * Template launches must keep their CLI console readable on every route: a
 * new create, a resume, a failure, and a retry. These tests drive the real
 * launch pane and create wizard against channel progress from the mock.
 */

import { afterAll, describe, expect, it } from "vite-plus/test";
import { act } from "react";
import type { LaunchOutcome, SavedTemplate } from "../domain/templates";
import type { LaunchProgressDto, SavedTemplateDto } from "../domain/ipc/templates";
import type { KitOptionDto } from "../domain/ipc/catalog";
import { LaunchPage } from "../features/templates/components/LaunchPage";
import CreatePage from "../features/create/components/CreatePage";
import { installTauri, mountApp, type Mounted } from "./mount";
import { settle, waitFor } from "./wait";

type ProgressChannel = { onmessage?: (progress: LaunchProgressDto) => void };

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

const launchConsole = () =>
  [...document.querySelectorAll<HTMLPreElement>('[role="log"]')].find((element) =>
    element.getAttribute("aria-label")?.includes("Launch console output"),
  ) ?? null;

const launchButton = (label: string) =>
  [...document.querySelectorAll<HTMLButtonElement>("button")].find((candidate) =>
    (candidate.getAttribute("aria-label") ?? candidate.textContent ?? "").includes(label),
  );

const clickButton = async (label: string) => {
  const accessibleName = (candidate: HTMLButtonElement) =>
    candidate.getAttribute("aria-label") ?? candidate.textContent ?? "";
  const button = [...document.querySelectorAll<HTMLButtonElement>("button")].find((candidate) =>
    accessibleName(candidate).includes(label),
  );
  expect(button, `no button labelled ${label}`).toBeDefined();
  await act(async () => {
    button!.click();
    await settle(50);
  });
};

const mounted: Mounted[] = [];
afterAll(() => {
  for (const instance of mounted) instance.unmount();
});

describe("template launch console", () => {
  it("keeps create output visible after a failure and through a retry", async () => {
    const mock = installTauri();
    mock.handle("sandboxes", () => []);
    let attempt = 0;
    mock.handle("launch_template", (args) => {
      attempt += 1;
      const channel = args.onProgress as ProgressChannel | undefined;
      channel?.onmessage?.({ kind: "creating" });
      channel?.onmessage?.({ kind: "output", text: `pulling image attempt ${attempt}` });
      throw new Error("Environment creation failed. Launch file retained at /tmp/launch.yaml.");
    });
    const view = mountApp(
      <LaunchPage template={template} onLaunched={() => {}} onClose={() => {}} />,
      mock,
    );
    mounted.push(view);

    await waitFor(() => launchButton("Launch sandbox")?.disabled === false);
    await clickButton("Launch sandbox");
    await waitFor(() => launchConsole()?.textContent?.includes("pulling image attempt 1") ?? false);
    await waitFor(() => document.body.innerText.includes("Environment creation failed"));
    expect(launchConsole()?.textContent).toContain("pulling image attempt 1");

    await clickButton("Retry launch");
    await waitFor(() => launchConsole()?.textContent?.includes("pulling image attempt 2") ?? false);
    // The failed attempt's diagnostics stay above the retry output.
    expect(launchConsole()?.textContent).toContain("pulling image attempt 1");
  }, 90_000);

  it("streams startup output when resuming an existing sandbox", async () => {
    const mock = installTauri();
    mock.handle("sandboxes", () => [
      { name: "web", state: "running", agent: "claude-code", workspaces: [template.workspace] },
    ]);
    let finish: ((outcome: LaunchOutcome) => void) | null = null;
    mock.handle("launch_template", (args) => {
      const channel = args.onProgress as ProgressChannel | undefined;
      channel?.onmessage?.({ kind: "starting" });
      channel?.onmessage?.({ kind: "output", text: "Starting existing sandbox web…" });
      return new Promise<LaunchOutcome>((resolve) => {
        finish = resolve;
      });
    });
    let handedOff: string | null = null;
    const resumeTemplate = { ...template, name: "web" };
    const view = mountApp(
      <LaunchPage
        template={resumeTemplate}
        onLaunched={(sandbox) => {
          handedOff = sandbox;
        }}
        onClose={() => {}}
      />,
      mock,
    );
    mounted.push(view);

    await waitFor(() => document.body.innerText.includes("Resume web"));
    await clickButton("Resume sandbox");
    await waitFor(
      () => launchConsole()?.textContent?.includes("Starting existing sandbox web…") ?? false,
    );
    await act(async () => {
      finish?.({
        resumed: true,
        message:
          "Started existing sandbox web in the background using its existing agent, kits, and workspace.\nresume-command-output",
      });
      await settle(50);
    });
    // A resume also waits for the explicit handoff and keeps its output visible.
    await waitFor(() => document.body.innerText.includes("Sandbox resumed"));
    expect(document.body.innerText).toContain(
      "web is running again with its existing agent, kits, and workspace.",
    );
    expect(handedOff).toBeNull();
    expect(launchConsole()?.textContent).toContain("Starting existing sandbox web…");
    // The console keeps the CLI's summary sentence, not its whole message.
    expect(launchConsole()?.textContent).toContain("Started existing sandbox web in the background");
    expect(launchConsole()?.textContent).not.toContain("resume-command-output");
    await clickButton("View sandbox");
    expect(handedOff).toBe("web");
  }, 90_000);

  it("shows wizard launch output live and keeps it after a failure and retry", async () => {
    const mock = installTauri();
    mock.handle("read_template_details", () => ({
      template: savedDto,
      agent: agentDto,
      mixins: [],
      arguments: {},
    }));
    mock.handle("get_providers", () => []);
    mock.handle("discover_kits", () => ({ kits: [agentDto], warnings: [] }));
    mock.handle("update_template", () => savedDto);
    const pending: Array<{
      report: (progress: LaunchProgressDto) => void;
      resolve: (outcome: LaunchOutcome) => void;
      reject: (error: Error) => void;
    }> = [];
    mock.handle("launch_template", (args) => {
      const channel = args.onProgress as ProgressChannel | undefined;
      return new Promise<LaunchOutcome>((resolve, reject) => {
        pending.push({
          report: (progress) => channel?.onmessage?.(progress),
          resolve,
          reject,
        });
      });
    });
    let handedOff: string | null = null;
    const view = mountApp(
      <CreatePage
        templateId={template.id}
        onClose={() => {}}
        onLaunched={(sandbox) => {
          handedOff = sandbox;
        }}
      />,
      mock,
    );
    mounted.push(view);

    await waitFor(() => document.body.innerText.includes("Choose an agent or workload"));
    await clickButton("Choose tools");
    await clickButton("Review template");
    await clickButton("Update & launch");
    await waitFor(() => pending.length === 1);

    await act(async () => {
      pending[0].report({ kind: "creating" });
      pending[0].report({ kind: "output", text: "pulling image for the updated template" });
      await settle(50);
    });
    await waitFor(
      () =>
        launchConsole()?.textContent?.includes("pulling image for the updated template") ?? false,
    );
    // Progress status sits beside the icon in the pane header, not duplicated above the console.
    expect(document.querySelector(".panehead")?.textContent).toContain("Launching sandbox");
    expect(document.querySelector(".panehead")?.textContent).toContain(
      "Creating the sandbox image and container…",
    );
    expect(document.querySelector(".launch-console .statusline")).toBeNull();
    expect(document.querySelector(".catalog-yaml-details")).toBeNull();

    await act(async () => {
      pending[0].reject(
        new Error("Environment creation failed. Launch file retained at /tmp/launch.yaml."),
      );
      await settle(50);
    });
    await waitFor(() =>
      document.body.innerText.includes("Template saved, but the sandbox could not be launched."),
    );
    expect(document.querySelector(".panehead")?.textContent).toContain("Launch failed");
    expect(launchConsole()?.textContent).toContain("pulling image for the updated template");

    await clickButton("Retry launch");
    await waitFor(() => pending.length === 2);
    await act(async () => {
      pending[1].report({ kind: "output", text: "pulling image on retry" });
      await settle(50);
    });
    await waitFor(() => launchConsole()?.textContent?.includes("pulling image on retry") ?? false);
    expect(launchConsole()?.textContent).toContain("pulling image for the updated template");

    await act(async () => {
      pending[1].resolve({
        resumed: false,
        message:
          "Created and started sandbox web-app in the background without attaching an interactive session.\ncreated",
      });
      await settle(50);
    });
    await waitFor(() => document.body.innerText.includes("Sandbox launched"));
    expect(document.querySelector(".panehead")?.textContent).toContain(
      "web-app is ready in your sandboxes.",
    );
    expect(document.querySelector(".launch-console .statusline")).toBeNull();
    expect(document.querySelector(".catalog-yaml-details")).toBeNull();
    expect(document.body.innerText).not.toContain(template.path);
    expect(launchConsole()?.textContent).toContain("pulling image on retry");
    // Success does not hand off by itself: the panel stays until View sandbox.
    expect(handedOff).toBeNull();
    await clickButton("View sandbox");
    expect(handedOff).toBe("web-app");
  }, 90_000);

  it("reports a CLI resume on the wizard's finished panel", async () => {
    const mock = installTauri();
    mock.handle("read_template_details", () => ({
      template: savedDto,
      agent: agentDto,
      mixins: [],
      arguments: {},
    }));
    mock.handle("get_providers", () => []);
    mock.handle("discover_kits", () => ({ kits: [agentDto], warnings: [] }));
    mock.handle("update_template", () => savedDto);
    mock.handle("launch_template", () => ({
      resumed: true,
      message:
        "Started existing sandbox web-app in the background using its existing agent, kits, and workspace.\nresume-command-output",
    }));
    const view = mountApp(
      <CreatePage templateId={template.id} onClose={() => {}} onLaunched={() => {}} />,
      mock,
    );
    mounted.push(view);

    await waitFor(() => document.body.innerText.includes("Choose an agent or workload"));
    await clickButton("Choose tools");
    await clickButton("Review template");
    await clickButton("Update & launch");
    await waitFor(() => document.body.innerText.includes("Sandbox resumed"));
    // The panel must not claim the template was applied when the sandbox existed.
    expect(document.querySelector(".panehead")?.textContent).toContain(
      "web-app is running again with its existing agent, kits, and workspace.",
    );
    expect(document.body.innerText).not.toContain("web-app is ready in your sandboxes.");
    expect(launchConsole()?.textContent).toContain(
      "Started existing sandbox web-app in the background",
    );
    expect(launchConsole()?.textContent).not.toContain("resume-command-output");
  }, 90_000);
});
