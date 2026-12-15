import { afterEach, describe, expect, it } from "vite-plus/test";
import { act } from "react";
import type { SavedTemplate } from "../domain/templates";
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

let mounted: Mounted | null = null;

afterEach(() => {
  mounted?.unmount();
  mounted = null;
});

function setInput(input: HTMLInputElement, value: string) {
  const descriptor = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value");
  descriptor?.set?.call(input, value);
  input.dispatchEvent(new Event("input", { bubbles: true }));
}

describe("LaunchPage name check and authoritative outcome", () => {
  it("fetches the sandbox list once on mount without spawning extra reads while typing", async () => {
    const mock = installTauri();
    let listCalls = 0;
    mock.handle("sandboxes", () => {
      listCalls += 1;
      return [{ name: "existing-box", state: "stopped", agent: "claude-code", workspaces: [] }];
    });

    mounted = mountApp(
      <LaunchPage template={template} onClose={() => {}} onLaunched={() => {}} />,
      mock,
    );

    const submit = () =>
      document.querySelector<HTMLButtonElement>('.launch-actions button[type="submit"]')!;
    await waitFor(() => !submit().disabled);
    expect(listCalls).toBe(1);

    const input = document.querySelector<HTMLInputElement>('input[id$="-launch-name"]')!;
    for (const next of ["e", "ex", "exi", "existing-box", "fresh-box"]) {
      await act(async () => {
        setInput(input, next);
        await settle();
      });
    }
    expect(listCalls).toBe(1);

    await act(async () => {
      setInput(input, "existing-box");
      await settle();
    });
    expect(submit().textContent).toContain("Resume sandbox");
    expect(listCalls).toBe(1);
  }, 30_000);

  it("gates launch when the sandbox list cannot be read and unlocks after Check again", async () => {
    const mock = installTauri();
    let fail = true;
    mock.handle("sandboxes", () => {
      if (fail) throw "daemon unreachable";
      return [];
    });

    mounted = mountApp(
      <LaunchPage template={template} onClose={() => {}} onLaunched={() => {}} />,
      mock,
    );

    await waitFor(() => document.body.textContent?.includes("daemon unreachable") ?? false);
    const submit = () =>
      document.querySelector<HTMLButtonElement>('.launch-actions button[type="submit"]')!;
    expect(submit().disabled).toBe(true);

    fail = false;
    const retry = [...document.querySelectorAll<HTMLButtonElement>("button")].find((b) =>
      b.textContent?.includes("Check again"),
    )!;
    await act(async () => {
      retry.click();
      await settle();
    });
    await waitFor(() => !submit().disabled);
  }, 30_000);

  it("reports Sandbox resumed from the CLI outcome even when the name appeared after mount", async () => {
    const mock = installTauri();
    mock.handle("sandboxes", () => []);
    mock.handle("launch_template", (args) => {
      const channel = args.onProgress as ProgressChannel | undefined;
      channel?.onmessage?.({ kind: "starting" });
      channel?.onmessage?.({ kind: "output", text: "Resuming externally created sandbox" });
      channel?.onmessage?.({ kind: "ready" });
      return {
        resumed: true,
        summary: "Started existing sandbox web-app in the background.",
      };
    });

    mounted = mountApp(
      <LaunchPage template={template} onClose={() => {}} onLaunched={() => {}} />,
      mock,
    );

    const submit = () =>
      document.querySelector<HTMLButtonElement>('.launch-actions button[type="submit"]')!;
    await waitFor(() => !submit().disabled);
    expect(submit().textContent).toContain("Launch sandbox");

    await act(async () => {
      submit().click();
      await settle();
    });
    await waitFor(() => document.querySelector("h1")?.textContent === "Sandbox resumed");
    expect(document.body.textContent).toContain("web-app is running again.");
    expect(document.querySelector("pre.console")?.textContent).toContain(
      "Started existing sandbox web-app in the background.",
    );
  }, 30_000);

  it("refreshes the sandbox list after a failed launch so a newly created sandbox shows as resumable", async () => {
    const mock = installTauri();
    let created = false;
    mock.handle("sandboxes", () =>
      created
        ? [{ name: "web-app", state: "stopped", agent: "claude-code", workspaces: [] }]
        : [],
    );
    mock.handle("launch_template", () => {
      created = true;
      throw "start failed after create";
    });

    mounted = mountApp(
      <LaunchPage template={template} onClose={() => {}} onLaunched={() => {}} />,
      mock,
    );

    const submit = () =>
      document.querySelector<HTMLButtonElement>('.launch-actions button[type="submit"]')!;
    await waitFor(() => !submit().disabled);
    await act(async () => {
      submit().click();
      await settle();
    });
    await waitFor(() => document.body.textContent?.includes("Resume web-app") ?? false);
  }, 30_000);
});
