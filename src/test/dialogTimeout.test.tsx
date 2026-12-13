/**
 * A hung CLI call must not leave a surface locked: the busy state deliberately
 * disables every control, so it needs a deadline that gives the user a retry
 * instead of trapping them until the app is killed.
 */

import { describe, expect, it, vi, afterEach } from "vite-plus/test";
import { act } from "react";
import { RemoveSandboxDialog } from "../features/dashboard/components/RemoveSandboxDialog";
import { LaunchPage } from "../features/templates/components/LaunchPage";
import {
  ACTION_TIMEOUT_MS,
  LAUNCH_STALL_TIMEOUT_MS,
  LAUNCH_TOTAL_TIMEOUT_MS,
  withActionTimeout,
} from "../common/lib/actionTimeout";
import type { SandboxInfo } from "../domain/sandbox";
import type { LaunchOutcome, SavedTemplate } from "../domain/templates";
import { installTauri, mountApp, type Mounted } from "./mount";
import { applyOverrides, parseOverrides } from "./mode/overrides";
import { waitFor } from "./wait";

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
  workspaces: [],
};

const template: SavedTemplate = {
  id: "web-app",
  name: "web2",
  path: "/home/user/.config/sandy/templates/web-app.yaml",
  agent: "opencode",
  workspace: "/home/user/projects/web",
  workspaceClone: false,
  additionalWorkspaces: [],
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

describe("surfaces waiting on a hung CLI call", () => {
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
    await waitFor(
      () => onClose.mock.calls.length > 0 && document.querySelector("dialog[open]") === null,
    );
  });

  it("re-enables the launch pane when progress stops", async () => {
    vi.useFakeTimers();
    const mock = installTauri();
    applyOverrides(mock, parseOverrides('{"launch_template":{"pending":true}}'));
    const onClose = vi.fn();
    mounted = mountApp(
      <LaunchPage template={template} onLaunched={() => {}} onClose={onClose} />,
      mock,
    );
    await flush();

    await act(async () => {
      button("Launch sandbox")?.click();
    });
    await flush();
    expect(button("Cancel")?.matches(":disabled"), "Cancel is locked while launching").toBe(true);
    expect(document.querySelector(".launch-page")).not.toBeNull();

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
    await waitFor(() => onClose.mock.calls.length > 0);
  });

  it("keeps a streaming launch alive while progress keeps arriving", async () => {
    vi.useFakeTimers();
    const mock = installTauri();
    let finish: (outcome: LaunchOutcome) => void = () => {};
    let report: (progress: unknown) => void = () => {};
    mock.handle("launch_template", (args) => {
      report = (progress) => {
        const channel = args.onProgress as { onmessage?: (value: unknown) => void };
        channel.onmessage?.(progress);
      };
      return new Promise<LaunchOutcome>((resolve) => {
        finish = resolve;
      });
    });
    const launched = vi.fn();
    mounted = mountApp(
      <LaunchPage template={template} onLaunched={launched} onClose={() => {}} />,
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
      finish({ resumed: false, message: "Created" });
    });
    await flush();
    expect(launched).not.toHaveBeenCalled();
    await act(async () => {
      button("View sandbox")?.click();
    });
    expect(launched).toHaveBeenCalledWith("web2");
  });

  it("ends a launch that keeps reporting progress after the total deadline", async () => {
    vi.useFakeTimers();
    const mock = installTauri();
    let report: (progress: unknown) => void = () => {};
    mock.handle("launch_template", (args) => {
      report = (progress) => {
        const channel = args.onProgress as { onmessage?: (value: unknown) => void };
        channel.onmessage?.(progress);
      };
      return new Promise<LaunchOutcome>(() => {});
    });
    mounted = mountApp(
      <LaunchPage template={template} onLaunched={() => {}} onClose={() => {}} />,
      mock,
    );
    await flush();

    await act(async () => {
      button("Launch sandbox")?.click();
    });
    await flush();

    // Progress inside each idle window keeps the idle deadline from firing.
    const step = LAUNCH_STALL_TIMEOUT_MS - 1_000;
    for (let index = 0; index < 4; index += 1) {
      await act(async () => {
        await vi.advanceTimersByTimeAsync(step);
      });
      await act(async () => {
        report({ kind: "output", text: `still building ${index}` });
      });
    }
    expect(document.body.textContent, "the idle deadline is still pushed back").not.toContain(
      "stopped reporting progress",
    );

    await act(async () => {
      await vi.advanceTimersByTimeAsync(LAUNCH_TOTAL_TIMEOUT_MS - step * 4 + 1);
    });
    expect(document.body.textContent).toContain("running for over an hour");
    expect(button("Cancel")?.matches(":disabled"), "Cancel unlocks after the total limit").toBe(
      false,
    );
  });
});
