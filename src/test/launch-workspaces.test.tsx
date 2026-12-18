/** Launch pane behavior for templates with additional workspaces. The pane must describe which host folders will be shared, block a launch sbx cannot accept, and only request a mountless launch when the user opts into one. */

import { afterEach, describe, expect, it } from "vite-plus/test";
import { act } from "react";
import { LaunchPage } from "../features/templates/components/LaunchPage";
import type { SavedTemplate } from "../domain/templates";
import { installTauri, mountApp, type Mounted } from "./mount";
import { settle, waitFor } from "./wait";

let mounted: Mounted | null = null;
afterEach(() => {
  mounted?.unmount();
  mounted = null;
});

const base: SavedTemplate = {
  id: "template",
  name: "Shared libs",
  path: "/home/user/.local/share/sandy/templates/shared-libs.yaml",
  agent: "claude",
  workspace: "",
  workspaceClone: false,
  additionalWorkspaces: [
    { path: "/home/user/libs", target: "/workspace/libs", readOnly: true },
    { path: "/home/user/docs", target: "", readOnly: false },
  ],
  kitVersion: 3,
  content: 'schemaVersion: "1"\nname: Shared libs\nagent: claude\n',
};

const extraOnly = base;
const primary = { ...base, id: "primary", name: "Web app", workspace: "/home/user/projects/web" };
const noMounts = { ...base, id: "mountless", name: "Scratch", additionalWorkspaces: [] };

const button = (label: string) =>
  [...document.querySelectorAll<HTMLButtonElement>("button")].find((candidate) =>
    (candidate.getAttribute("aria-label") ?? candidate.textContent ?? "").includes(label),
  );

const checkbox = (label: string) =>
  [...document.querySelectorAll<HTMLLabelElement>("label.check")]
    .find((candidate) => candidate.textContent?.includes(label))
    ?.querySelector<HTMLInputElement>('input[type="checkbox"]');

async function open(template: SavedTemplate) {
  const mock = installTauri();
  let request: Record<string, unknown> | null = null;
  mock.handle("sandboxes", () => []);
  mock.handle("launch_template", (args) => {
    request = args;
    return Promise.resolve({ resumed: false, summary: "" });
  });
  mounted = mountApp(
    <LaunchPage template={template} onLaunched={() => {}} onClose={() => {}} />,
    mock,
  );
  await waitFor(() => document.querySelector(".launch-page") !== null);
  await waitFor(() => {
    const submit = button("Launch sandbox");
    return (
      submit !== undefined &&
      !(document.body.textContent ?? "").includes("Checking existing sandboxes")
    );
  });
  return {
    request: () => request,
    launch: async () => {
      await act(async () => {
        button("Launch sandbox")?.click();
        await settle();
      });
      await waitFor(() => (document.body.textContent ?? "").includes("Sandbox launched"));
    },
  };
}

describe("launching templates with additional workspaces", () => {
  it("keeps kit-only mounts unless explicitly dropped", async () => {
    const dialog = await open({ ...noMounts, kitMounts: ["./cache"] });
    expect(document.body.textContent).toContain("./cache");
    expect(checkbox("Run with no host workspaces")?.checked).toBe(false);
    await dialog.launch();
    expect(dialog.request()).not.toHaveProperty("workspace");
  });

  it("lets a managed template resolve its saved relative workspace at launch", async () => {
    const dialog = await open({ ...primary, workspace: "./web-app" });
    await dialog.launch();
    expect(dialog.request()).not.toHaveProperty("workspace");
  });

  it("blocks an extra-only template's default launch until mountless is chosen", async () => {
    const dialog = await open(extraOnly);

    // sbx needs a main workspace, so the pane explains the block instead of promising an attachment that would fail.
    expect(document.body.textContent).toContain("Main workspace required");
    expect(document.body.textContent).toContain("Docker Sandboxes requires a main workspace");
    expect(document.body.textContent).toContain("2 additional workspaces");
    expect(document.body.textContent).toContain("/home/user/libs");
    expect(document.body.textContent).toContain("/workspace/libs");
    expect(checkbox("Run with no host workspaces")?.checked).toBe(false);
    expect(button("Launch sandbox")?.disabled).toBe(true);

    // The explicit mountless choice remains the working path and says what it drops.
    await act(async () => {
      checkbox("Run with no host workspaces")?.click();
      await settle();
    });
    expect(document.body.textContent).toContain(
      "Choose a name. This mountless launch drops the 2 additional workspaces.",
    );
    expect(button("Launch sandbox")?.disabled).toBe(false);

    await dialog.launch();
    expect(dialog.request()!.workspace).toBe("");
  }, 60_000);

  it("still resumes an existing extra-only sandbox", async () => {
    const mock = installTauri();
    mock.handle("sandboxes", () => [
      { name: "Shared-libs", state: "running", agent: "claude", workspaces: [] },
    ]);
    let request: Record<string, unknown> | null = null;
    mock.handle("launch_template", (args) => {
      request = args;
      return Promise.resolve({ resumed: true, summary: "" });
    });
    mounted = mountApp(
      <LaunchPage template={extraOnly} onLaunched={() => {}} onClose={() => {}} />,
      mock,
    );

    // The template is not applied again, so the missing primary workspace cannot block a resume of an already-created sandbox.
    await waitFor(() => (document.body.textContent ?? "").includes("Resume Shared-libs"));
    await act(async () => {
      button("Resume sandbox")?.click();
      await settle();
    });
    await waitFor(() => (document.body.textContent ?? "").includes("Sandbox resumed"));
    expect(request).toMatchObject({ name: "Shared-libs" });
    expect(request).not.toHaveProperty("workspace");
  }, 60_000);

  it("drops an extra-only template's mounts when the launch is mountless", async () => {
    const dialog = await open(extraOnly);

    await act(async () => {
      checkbox("Run with no host workspaces")?.click();
      await settle();
    });
    expect(document.body.textContent).toContain("No folder from this computer will be shared");

    await dialog.launch();
    expect(dialog.request()!.workspace).toBe("");
  }, 60_000);

  it("drops the primary and additional mounts together for a mountless launch", async () => {
    const dialog = await open(primary);

    expect(document.body.textContent).toContain("Also mounts 2 additional workspaces");
    expect(checkbox("Run without a workspace (mountless)")?.checked).toBe(false);

    await act(async () => {
      checkbox("Run without a workspace (mountless)")?.click();
      await settle();
    });
    expect(document.body.textContent).toContain(
      "No folder from this computer will be shared, including the 2 additional workspaces.",
    );

    await dialog.launch();
    expect(dialog.request()!.workspace).toBe("");
  }, 60_000);

  it("keeps the primary path and additional mounts when the launch is not mountless", async () => {
    const dialog = await open(primary);
    await dialog.launch();
    expect(dialog.request()!.workspace).toBe("/home/user/projects/web");
  }, 60_000);

  it("states that a template with no mounts is mountless", async () => {
    const dialog = await open(noMounts);

    expect(document.body.textContent).toContain(
      "Choose a name. This template has no host workspaces, so the sandbox is mountless.",
    );
    // A mountless template has no mount slot to redirect, so the pane must not offer a folder that the backend would refuse.
    expect(document.querySelector('.launch-panel input[type="checkbox"]')).toBeNull();
    expect(document.querySelector('.launch-panel input[id$="-launch-workspace"]')).toBeNull();
    await dialog.launch();
    expect(dialog.request()!.workspace).toBe("");
  }, 60_000);
});
