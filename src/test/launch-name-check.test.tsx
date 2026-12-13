/**
 * The launch pane must not treat an unresolved sandbox list as a free name:
 * doing so hides the resume banner, keeps the workspace controls editable, and
 * promises a template launch the CLI may not perform. These tests cover a
 * pending read, a failed read, the deadline, an existing name, and a new one.
 */

import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { act } from "react";
import type { SavedTemplate } from "../domain/templates";
import { LaunchPage } from "../features/templates/components/LaunchPage";
import { ACTION_TIMEOUT_MS } from "../common/lib/actionTimeout";
import { installTauri, mountApp, type Mounted } from "./mount";
import { waitFor } from "./wait";

let mounted: Mounted | null = null;

afterEach(() => {
  mounted?.unmount();
  mounted = null;
  vi.useRealTimers();
});

const template: SavedTemplate = {
  id: "tpl-web",
  name: "web",
  path: "/home/user/.local/share/sandy/templates/web.yaml",
  agent: "claude-code",
  workspace: "/home/user/projects/web",
  workspaceClone: false,
  additionalWorkspaces: [],
  kitVersion: 2,
  content: 'schemaVersion: "1"\nname: web\nagent: claude-code',
};

const button = (label: string) =>
  [...document.querySelectorAll<HTMLButtonElement>("button")].find((candidate) =>
    (candidate.getAttribute("aria-label") ?? candidate.textContent ?? "").includes(label),
  );

const launchButton = () => button("Launch sandbox");
const resumeButton = () => button("Resume sandbox");

const workspaceInput = () =>
  document.querySelector<HTMLInputElement>('input[placeholder="Absolute project path"]');

const flush = async () => {
  await act(async () => {
    await Promise.resolve();
  });
};

const pane = () => <LaunchPage template={template} onLaunched={() => {}} onClose={() => {}} />;

/** A read that stays unresolved until the test releases it, so the shared
 * in-flight promise is not left pending for the next test in this file. */
const holdRead = (mock: ReturnType<typeof installTauri>) => {
  let release: (rows: unknown[]) => void = () => {};
  mock.handle(
    "sandboxes",
    () =>
      new Promise((resolve) => {
        release = resolve;
      }),
  );
  return (rows: unknown[] = []) => release(rows);
};

describe("launch name check", () => {
  it("keeps launch disabled and says it is checking while the read is pending", async () => {
    const mock = installTauri();
    const release = holdRead(mock);
    mounted = mountApp(pane(), mock);

    await waitFor(() => document.body.innerText.includes("Checking whether web already exists"));
    expect(launchButton()?.disabled, "launch waits for the name verdict").toBe(true);
    expect(document.body.innerText).not.toContain("Resume web");

    await act(async () => {
      release([]);
      await Promise.resolve();
    });
    await waitFor(() => launchButton()?.disabled === false);
  }, 90_000);

  it("reports a failed read and offers a retry instead of assuming a free name", async () => {
    const mock = installTauri();
    mock.handle("sandboxes", () => {
      throw new Error("Could not reach the sandbox daemon.");
    });
    mounted = mountApp(pane(), mock);

    await waitFor(() =>
      document.body.innerText.includes("check whether this sandbox name already exists"),
    );
    expect(launchButton()?.disabled, "an unknown verdict does not launch").toBe(true);
    expect(document.body.innerText).not.toContain("Resume web");

    mock.handle("sandboxes", () => []);
    await act(async () => {
      button("Check again")?.click();
      await Promise.resolve();
    });
    await waitFor(() => launchButton()?.disabled === false);
    expect(document.body.innerText).not.toContain("check whether this sandbox name");
  }, 90_000);

  it("locks the workspace and offers a resume when the name already exists", async () => {
    const mock = installTauri();
    mock.handle("sandboxes", () => [
      { name: "web", state: "running", agent: "claude-code", workspaces: [template.workspace] },
    ]);
    mounted = mountApp(pane(), mock);

    await waitFor(() => document.body.innerText.includes("Resume web"));
    expect(resumeButton()?.disabled).toBe(false);
    // A resume keeps the recorded workspace, so the editable choice is gone.
    expect(workspaceInput()).toBeNull();
    expect(document.body.innerText).toContain("This sandbox keeps its agent, kits, workspace");
  }, 90_000);

  it("enables a new launch once the read finds no sandbox with that name", async () => {
    const mock = installTauri();
    mock.handle("sandboxes", () => []);
    mounted = mountApp(pane(), mock);

    await waitFor(() => launchButton()?.disabled === false);
    expect(document.body.innerText).not.toContain("Resume web");
    expect(document.body.innerText).not.toContain("Checking whether");
    expect(workspaceInput()?.disabled).toBe(false);
  }, 90_000);

  it("treats a read that never answers as failed at the deadline", async () => {
    vi.useFakeTimers();
    const mock = installTauri();
    const release = holdRead(mock);
    mounted = mountApp(pane(), mock);
    await flush();
    expect(launchButton()?.disabled, "launch stays disabled while checking").toBe(true);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(ACTION_TIMEOUT_MS + 1);
    });
    expect(document.body.innerText).toContain("check whether this sandbox name already exists");
    expect(launchButton()?.disabled, "a timed-out read does not launch").toBe(true);

    vi.useRealTimers();
    await act(async () => {
      release([]);
      await Promise.resolve();
    });
  }, 90_000);
});
