/**
 * A launch console is fed by provider-controlled build output. A long stream
 * must stay bounded in the DOM and must not freeze the pane, and terminal
 * control or bidi characters must never reach the rendered text.
 */

import { afterAll, describe, expect, it } from "vite-plus/test";
import { act } from "react";
import type { LaunchOutcome, SavedTemplate } from "../domain/templates";
import type { LaunchProgressDto } from "../domain/ipc/templates";
import { LaunchPage } from "../features/templates/components/LaunchPage";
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

const launchConsole = () =>
  [...document.querySelectorAll<HTMLPreElement>('[role="log"]')].find((element) =>
    element.getAttribute("aria-label")?.includes("Launch console output"),
  ) ?? null;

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

const launchButton = () =>
  [...document.querySelectorAll<HTMLButtonElement>("button")].find((candidate) =>
    (candidate.getAttribute("aria-label") ?? candidate.textContent ?? "").includes(
      "Launch sandbox",
    ),
  );

/** The pane gates launch on the sandbox-list name check, so wait for its verdict. */
const startLaunch = async () => {
  await waitFor(() => launchButton()?.disabled === false);
  await clickButton("Launch sandbox");
};

const mountLaunch = () => {
  const mock = installTauri();
  mock.handle("sandboxes", () => []);
  let report: ((progress: LaunchProgressDto) => void) | null = null;
  mock.handle("launch_template", (args) => {
    const channel = args.onProgress as ProgressChannel | undefined;
    report = (progress) => channel?.onmessage?.(progress);
    return new Promise<LaunchOutcome>(() => {});
  });
  const view = mountApp(
    <LaunchPage template={template} onLaunched={() => {}} onClose={() => {}} />,
    mock,
  );
  mounted.push(view);
  return () => report;
};

describe("launch console bounds", () => {
  it("renders 10,000 lines as a bounded, responsive console", async () => {
    const report = mountLaunch();
    await startLaunch();
    await waitFor(() => report() !== null);

    const started = performance.now();
    // Deliver bursts like the IPC channel does, giving the coalescing timer a
    // chance to paint between them instead of one render per line.
    for (let batch = 0; batch < 100; batch += 1) {
      await act(async () => {
        for (let offset = 0; offset < 100; offset += 1) {
          const index = batch * 100 + offset;
          report()?.({ kind: "output", text: `line ${index} ${"x".repeat(80)}` });
        }
        await settle(40);
      });
    }
    const elapsed = performance.now() - started;
    // One long line must be capped before it reaches the DOM too.
    await act(async () => {
      report()?.({ kind: "output", text: "long \u202e" + "y".repeat(20_000) });
      await settle(50);
    });

    const text = launchConsole()?.textContent ?? "";
    expect(text).toContain("line 9999");
    expect(text).toContain("truncated");
    expect(text.length).toBeLessThan(70_000);
    expect(elapsed).toBeLessThan(20_000);
  }, 120_000);

  it("neutralizes terminal control and bidi characters before display", async () => {
    const report = mountLaunch();
    await startLaunch();
    await waitFor(() => report() !== null);

    await act(async () => {
      report()?.({
        kind: "output",
        text: "colored \u001b[31mred\u001b[0m then \u202e bidi \r carriage \u0000 null",
      });
      await settle(50);
    });

    const text = launchConsole()?.textContent ?? "";
    expect(text).toContain("colored red then  bidi  carriage  null");
    for (const unsafe of ["\u001b", "\u202e", "\r", "\u0000", "[31m"]) {
      expect(text).not.toContain(unsafe);
    }
  }, 90_000);
});
