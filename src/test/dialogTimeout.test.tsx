/** A hung CLI call must not leave a surface locked: the busy state deliberately disables every control, so it needs a deadline that gives the user a retry instead of trapping them until the app is killed. */

import { describe, expect, it, vi, afterEach } from "vite-plus/test";
import { act } from "react";
import App from "../App";
import { RemoveSandboxDialog } from "../features/dashboard/components/RemoveSandboxDialog";
import { LaunchPage } from "../features/templates/components/LaunchPage";
import {
  ACTION_TIMEOUT_MS,
  LAUNCH_STALL_TIMEOUT_MS,
  withActionTimeout,
} from "../common/lib/actionTimeout";
import type { SandboxInfo } from "../domain/sandbox";
import type { SavedTemplateDto } from "../domain/ipc/templates";
import type { SavedTemplate } from "../domain/templates";
import { applyTemplateYaml, templatesResponse } from "./fixtures";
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
    expect(
      button("Cancel")?.getAttribute("aria-disabled"),
      "Cancel is locked while the removal runs",
    ).toBe("true");
    expect(document.querySelector("dialog[open]")).not.toBeNull();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(ACTION_TIMEOUT_MS + 1);
    });
    expect(document.body.textContent).toContain("did not finish");
    expect(
      button("Cancel")?.getAttribute("aria-disabled"),
      "Cancel must be usable after the deadline",
    ).toBeNull();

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

  it("times out a stuck YAML save, keeps the draft, unlocks navigation, and retries", async () => {
    vi.useFakeTimers();
    const mock = installTauri();
    const scratch = templatesResponse.find((template) => template.id === "tpl-2")!;
    let saveCalls = 0;
    let savedContent = "";
    let finishFirst: ((value: SavedTemplateDto) => void) | undefined;
    mock.handle("update_template_yaml", (args) => {
      saveCalls += 1;
      if (saveCalls === 1) {
        return new Promise<SavedTemplateDto>((resolve) => {
          finishFirst = resolve;
        });
      }
      savedContent = String(args.content);
      return applyTemplateYaml(scratch, savedContent);
    });
    mounted = mountApp(<App />, mock);
    await flush();

    const clickNow = async (element: HTMLElement | null | undefined, label: string) => {
      expect(element, `no control labelled ${label}`).toBeTruthy();
      await act(async () => {
        element!.click();
      });
      await flush();
    };
    const settingsRail = () =>
      document.querySelector<HTMLButtonElement>('.rail [aria-label="Settings"]');
    const saveButton = () =>
      document.querySelector<HTMLButtonElement>(".yaml-toolbar-actions button.primary");
    const deleteButton = () => document.querySelector<HTMLButtonElement>(".template-danger button");

    await clickNow(button("Templates"), "Templates");
    await clickNow(button("Scratch"), "Scratch");
    await clickNow(button("Advanced"), "Advanced");

    const area = document.querySelector<HTMLTextAreaElement>(
      'textarea[aria-label="Saved YAML for Scratch"]',
    )!;
    const draft = `${area.value}# edited\n`;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")?.set?.call(area, draft);
      area.setSelectionRange(draft.length, draft.length);
      area.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await flush();

    await clickNow(saveButton(), "Save YAML");
    expect(saveButton()?.textContent?.trim()).toBe("Saving…");
    expect(saveButton()?.disabled).toBe(true);
    expect(deleteButton()?.disabled, "Delete is locked while the save is in flight").toBe(true);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(ACTION_TIMEOUT_MS + 1);
    });
    await flush();

    expect(document.body.innerText).toContain("Couldn’t save environment YAML.");
    expect(document.body.innerText).toContain(
      "Saving environment YAML did not finish in time. Try again.",
    );
    expect(document.body.innerText).not.toContain("ActionTimeoutError");
    expect(saveButton()?.textContent?.trim()).toBe("Save YAML");
    expect(saveButton()?.disabled).toBe(false);
    expect(deleteButton()?.disabled).toBe(false);
    expect(area.value).toBe(draft);

    // A late success from the timed-out command must not clear the draft or toast.
    await act(async () => {
      finishFirst?.(applyTemplateYaml(scratch, `${scratch.content}# stale\n`));
    });
    await flush();
    expect(document.body.innerText).not.toContain("Environment YAML saved.");
    expect(area.value).toBe(draft);

    // Back and rail navigation are unlocked again: they offer the unsaved-change prompt instead of silently doing nothing.
    await clickNow(button("Close advanced YAML editor"), "Close advanced");
    await clickNow(button("Back to Templates"), "Back to Templates");
    expect(document.body.innerText).toContain("You have unsaved YAML changes.");
    expect(document.querySelector(".template-inspector-host")).not.toBeNull();
    await clickNow(button("Keep editing"), "Keep editing");
    await clickNow(button("Close advanced YAML editor"), "Close advanced");
    await clickNow(settingsRail(), "Settings");
    expect(document.body.innerText).toContain("You have unsaved YAML changes.");
    expect(settingsRail()?.getAttribute("aria-current")).toBeNull();
    expect(document.querySelector(".template-inspector-host")).not.toBeNull();
    await clickNow(button("Keep editing"), "Keep editing");

    // Retrying the save succeeds with the retained draft.
    await clickNow(saveButton(), "Save YAML");
    expect(savedContent).toBe(draft);
    expect(document.body.innerText).toContain("Environment YAML saved.");
    expect(document.body.innerText).not.toContain("Unsaved changes");

    await clickNow(button("Close advanced YAML editor"), "Close advanced");
    await clickNow(settingsRail(), "Settings");
    expect(settingsRail()?.getAttribute("aria-current")).toBe("page");
  }, 90_000);

  it("keeps a streaming launch alive while progress keeps arriving", async () => {
    vi.useFakeTimers();
    const mock = installTauri();
    let finish: (outcome: { resumed: boolean; summary: string }) => void = () => {};
    let report: (progress: unknown) => void = () => {};
    mock.handle("launch_template", (args) => {
      report = (progress) => {
        const channel = args.onProgress as { onmessage?: (value: unknown) => void };
        channel.onmessage?.(progress);
      };
      return new Promise<{ resumed: boolean; summary: string }>((resolve) => {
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
      finish({ resumed: false, summary: "Created" });
    });
    await flush();
    expect(launched).not.toHaveBeenCalled();
    await act(async () => {
      button("View sandbox")?.click();
    });
    expect(launched).toHaveBeenCalledWith("web2");
  });
});
