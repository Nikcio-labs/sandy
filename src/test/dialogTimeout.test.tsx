/**
 * A hung CLI call must not leave a dialog locked: the busy state deliberately
 * disables every control and suppresses Escape, so it needs a deadline that
 * gives the user a retry instead of trapping them until the app is killed.
 */

import { describe, expect, it, vi, afterEach } from "vite-plus/test";
import { act } from "react";
import { RemoveSandboxDialog } from "../features/dashboard/components/RemoveSandboxDialog";
import { LaunchDialog } from "../features/templates/components/LaunchDialog";
import {
  ACTION_TIMEOUT_MS,
  LAUNCH_STALL_TIMEOUT_MS,
  withActionTimeout,
} from "../common/lib/actionTimeout";
import type { SandboxInfo } from "../domain/sandbox";
import type { SavedTemplate } from "../domain/templates";
import { installTauri, mountApp, type Mounted } from "./mount";
import { applyOverrides, parseOverrides } from "./mode/overrides";

let mounted: Mounted | null = null;

afterEach(() => {
  mounted?.unmount();
  mounted = null;
  vi.useRealTimers();
});

const button = (label: string) =>
  [...document.querySelectorAll<HTMLButtonElement>("button")].find((candidate) =>
    (candidate.getAttribute("aria-label") ?? candidate.textContent ?? "").includes(label),
  );

const flush = async () => {
  await act(async () => {
    await Promise.resolve();
  });
};

const sandbox: SandboxInfo = {
  name: "experiments",
  state: "stopped",
  agent: "opencode",
  workspace: "",
};

const template: SavedTemplate = {
  id: "web-app",
  name: "web2",
  path: "/home/user/.config/sandy/templates/web-app.yaml",
  agent: "opencode",
  workspace: "/home/user/projects/web",
  kitVersion: 2,
  content: "name: web2\n",
};

describe("action timeout", () => {
  it("rejects a CLI call that never settles", async () => {
    await expect(
      withActionTimeout(10, "The CLI did not finish.", () => new Promise<never>(() => {})),
    ).rejects.toThrow("The CLI did not finish.");
  });
});

describe("dialogs waiting on a hung CLI call", () => {
  it("re-enables the remove dialog and offers a retry", async () => {
    vi.useFakeTimers();
    const mock = installTauri();
    applyOverrides(mock, parseOverrides('{"remove_sandbox":{"pending":true}}'));
    const onClose = vi.fn();
    mounted = mountApp(
      <RemoveSandboxDialog sandbox={sandbox} onRemoved={() => {}} onClose={onClose} />,
      mock,
    );
    await flush();

    await act(async () => {
      button("Remove sandbox")?.click();
    });
    await flush();
    expect(button("Cancel")?.disabled, "Cancel is locked while the removal runs").toBe(true);
    expect(document.querySelector("dialog[open]")).not.toBeNull();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(ACTION_TIMEOUT_MS + 1);
    });
    expect(document.body.textContent).toContain("did not finish");
    expect(button("Cancel")?.disabled, "Cancel must be usable after the deadline").toBe(false);

    vi.useRealTimers();
    await act(async () => {
      button("Cancel")?.click();
    });
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
    expect(onClose).toHaveBeenCalled();
    expect(document.querySelector("dialog[open]")).toBeNull();
  });

  it("re-enables the launch dialog when progress stops", async () => {
    vi.useFakeTimers();
    const mock = installTauri();
    applyOverrides(mock, parseOverrides('{"launch_template":{"pending":true}}'));
    const onClose = vi.fn();
    mounted = mountApp(
      <LaunchDialog template={template} onLaunched={() => {}} onClose={onClose} />,
      mock,
    );
    await flush();

    await act(async () => {
      button("Launch sandbox")?.click();
    });
    await flush();
    // The form fieldset disables Cancel and the close icon while launching.
    expect(button("Cancel")?.matches(":disabled"), "Cancel is locked while launching").toBe(true);
    expect(document.querySelector("dialog[open]")).not.toBeNull();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(LAUNCH_STALL_TIMEOUT_MS + 1);
    });
    expect(document.body.textContent).toContain("stopped reporting progress");
    expect(button("Cancel")?.matches(":disabled"), "Cancel must be usable after the stall").toBe(
      false,
    );

    vi.useRealTimers();
    await act(async () => {
      button("Cancel")?.click();
    });
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
    expect(onClose).toHaveBeenCalled();
    expect(document.querySelector("dialog[open]")).toBeNull();
  });

  it("keeps a streaming launch alive while progress keeps arriving", async () => {
    vi.useFakeTimers();
    const mock = installTauri();
    let finish: (name: string) => void = () => {};
    let report: (progress: unknown) => void = () => {};
    mock.handle("launch_template", (args) => {
      report = (progress) => {
        const channel = args.onProgress as { onmessage?: (value: unknown) => void };
        channel.onmessage?.(progress);
      };
      return new Promise<string>((resolve) => {
        finish = resolve;
      });
    });
    const launched = vi.fn();
    mounted = mountApp(
      <LaunchDialog template={template} onLaunched={launched} onClose={() => {}} />,
      mock,
    );
    await flush();

    await act(async () => {
      button("Launch sandbox")?.click();
    });
    await flush();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(LAUNCH_STALL_TIMEOUT_MS - 1_000);
    });
    expect(document.body.textContent, "no stall error before the idle limit").not.toContain(
      "stopped reporting progress",
    );

    await act(async () => {
      report({ kind: "creating" });
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(LAUNCH_STALL_TIMEOUT_MS - 1_000);
    });
    expect(
      document.body.textContent,
      "progress pushes the idle deadline back",
    ).not.toContain("stopped reporting progress");

    await act(async () => {
      finish("Created");
    });
    await flush();
    expect(launched).toHaveBeenCalledWith("web2 launched from web2.", "web2");
  });
});
