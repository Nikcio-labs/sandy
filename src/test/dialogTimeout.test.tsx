/** A hung CLI call must not leave a surface locked: the busy state deliberately disables every control, so it needs a deadline that gives the user a retry instead of trapping them until the app is killed. */

import { describe, expect, it, vi, afterEach } from "vite-plus/test";
import { act } from "react";
import App from "../App";
import { RemoveSandboxDialog } from "../features/dashboard/components/RemoveSandboxDialog";
import Secrets from "../features/settings/components/Secrets";
import { LaunchPage } from "../features/templates/components/LaunchPage";
import {
  ACTION_TIMEOUT_MS,
  LAUNCH_STALL_TIMEOUT_MS,
  withActionTimeout,
} from "../common/lib/actionTimeout";
import type { SecretListDto } from "../domain/ipc/secrets";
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

describe("secrets write and re-read deadlines", () => {
  const secretList = (secrets: SecretListDto["secrets"] = []): SecretListDto => ({
    secrets,
    customSecrets: [],
    shadowedServices: [],
    envOnlyCount: 0,
  });

  const githubRow = (preview: string): SecretListDto["secrets"][number] => ({
    scope: "global",
    scopeKind: "global",
    type: "service",
    name: "github",
    secret: preview,
  });

  const openSecretsDialog = () => document.querySelector<HTMLDialogElement>("dialog[open]");

  const buttonIn = (root: ParentNode, label: string) =>
    [...root.querySelectorAll<HTMLButtonElement>("button")].find(
      (candidate) =>
        candidate.getAttribute("aria-label") === label || candidate.textContent?.trim() === label,
    );

  const toolbarButton = (label: string) =>
    [...document.querySelectorAll<HTMLButtonElement>("button")].find(
      (candidate) => !candidate.closest("dialog") && candidate.textContent?.trim() === label,
    );

  const fieldFor = (label: string) => {
    const field = [...document.querySelectorAll("label")].find((candidate) =>
      candidate.textContent?.includes(label),
    );
    return (field?.control ?? null) as HTMLInputElement | null;
  };

  const flushAsync = async (rounds = 8) => {
    for (let index = 0; index < rounds; index += 1) {
      await act(async () => {
        await Promise.resolve();
      });
    }
  };

  const fill = async (label: string, value: string) => {
    const input = fieldFor(label);
    expect(input, `no field labelled ${label}`).not.toBeNull();
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(input, value);
      input!.dispatchEvent(new Event("input", { bubbles: true }));
      await Promise.resolve();
    });
  };

  const advancePastDeadline = async () => {
    await act(async () => {
      await vi.advanceTimersByTimeAsync(ACTION_TIMEOUT_MS + 1);
    });
    await flushAsync();
  };

  const openAddDialog = async () => {
    await flushAsync();
    const open = toolbarButton("Add secret");
    expect(open, "no Add secret button").toBeDefined();
    expect(open!.disabled).toBe(false);
    await act(async () => {
      open!.click();
    });
    await flushAsync();
    const dialog = openSecretsDialog();
    expect(dialog, "Add secret dialog did not open").not.toBeNull();
    await fill("Scope", "global");
    await fill("Secret name", "github");
    await fill("New value", "synthetic-token");
    return dialog!;
  };

  it("closes the add dialog at the deadline when the post-write re-read hangs and ignores a late answer", async () => {
    vi.useFakeTimers();
    const mock = installTauri();
    const initial = secretList([githubRow("****1111")]);
    let stored = structuredClone(initial);
    let reads = 0;
    let releaseLate: ((value: SecretListDto) => void) | null = null;
    mock.handle("list_secrets", () => {
      reads += 1;
      if (reads === 1) return structuredClone(initial);
      if (reads === 2) {
        return new Promise<SecretListDto>((resolve) => {
          releaseLate = resolve;
        });
      }
      return structuredClone(stored);
    });
    const writes: string[] = [];
    mock.handle("set_secret", (args) => {
      writes.push(`${String(args.scope)}:${String(args.name)}`);
      stored = secretList([githubRow("****2222")]);
      return "Stored";
    });
    mounted = mountApp(<Secrets />, mock);

    const dialog = await openAddDialog();
    const submit = buttonIn(dialog, "Add secret");
    expect(submit, "no Add secret submit").toBeDefined();
    expect(submit!.disabled).toBe(false);
    await act(async () => {
      submit!.click();
    });
    await flushAsync();
    expect(writes).toEqual(["global:github"]);
    expect(reads).toBe(2);
    expect(openSecretsDialog()).not.toBeNull();
    expect(dialog.querySelector("[aria-busy]")?.getAttribute("aria-busy")).toBe("true");
    expect(buttonIn(dialog, "Cancel")?.disabled).toBe(true);
    expect(buttonIn(dialog, "Close add-secret dialog")?.disabled).toBe(true);

    await advancePastDeadline();

    expect(openSecretsDialog()).toBeNull();
    const text = document.body.innerText;
    expect(text).toContain("Saved, but the updated list could not be read.");
    expect(text).toContain("The change was saved. Refresh to see the updated list.");
    expect(text).toContain("did not finish loading");
    expect(text).not.toContain("The secret change did not finish.");
    expect(text).toContain("****1111");
    expect(text).not.toContain("****2222");
    expect(document.querySelector(".pane-section")?.getAttribute("aria-busy")).toBe("false");
    expect(toolbarButton("Refresh")?.disabled).toBe(false);
    expect(toolbarButton("Add secret")?.disabled).toBe(false);
    expect(releaseLate).not.toBeNull();

    // The abandoned read still answers later with a different list; it must not overwrite the saved-unread state.
    await act(async () => {
      releaseLate!(secretList([githubRow("****9999")]));
    });
    await flushAsync();
    expect(document.body.innerText).not.toContain("****9999");
    expect(document.body.innerText).toContain("****1111");
    expect(document.body.innerText).toContain("Saved, but the updated list could not be read.");

    const retry = document.querySelector<HTMLButtonElement>(".banner.error button");
    expect(retry, "no saved-unread Refresh action").not.toBeNull();
    await act(async () => {
      retry!.click();
    });
    await flushAsync();
    expect(reads).toBe(3);
    expect(document.body.innerText).toContain("****2222");
    expect(document.body.innerText).not.toContain("Saved, but the updated list could not be read.");
  });

  it("unlocks the add dialog on a write timeout and lets Cancel and Escape work", async () => {
    vi.useFakeTimers();
    const mock = installTauri();
    mock.handle("list_secrets", () => secretList());
    mock.handle("set_secret", () => new Promise<never>(() => {}));
    mounted = mountApp(<Secrets />, mock);

    const dialog = await openAddDialog();
    const submit = buttonIn(dialog, "Add secret");
    await act(async () => {
      submit!.click();
    });
    await flushAsync();
    expect(buttonIn(dialog, "Cancel")?.disabled).toBe(true);
    const lockedCancel = new Event("cancel", { cancelable: true });
    dialog.dispatchEvent(lockedCancel);
    expect(lockedCancel.defaultPrevented, "Escape stays suppressed while the write runs").toBe(true);

    await advancePastDeadline();

    expect(openSecretsDialog()).not.toBeNull();
    expect(dialog.querySelector("[aria-busy]")?.getAttribute("aria-busy")).toBe("false");
    expect(document.body.innerText).toContain("The secret change did not finish.");
    const unlockedCancel = new Event("cancel", { cancelable: true });
    dialog.dispatchEvent(unlockedCancel);
    expect(unlockedCancel.defaultPrevented, "Escape is released after the deadline").toBe(false);
    expect(buttonIn(dialog, "Cancel")?.disabled).toBe(false);
    await act(async () => {
      buttonIn(dialog, "Cancel")!.click();
    });
    await flushAsync();
    expect(openSecretsDialog()).toBeNull();
  });

  it("ignores an add write that resolves after the deadline", async () => {
    vi.useFakeTimers();
    const mock = installTauri();
    let reads = 0;
    let writes = 0;
    let resolveWrite: (() => void) | null = null;
    mock.handle("list_secrets", () => {
      reads += 1;
      if (reads === 2) return new Promise<SecretListDto>(() => {});
      return secretList([githubRow("****1111")]);
    });
    mock.handle("set_secret", () => {
      writes += 1;
      return new Promise<string>((resolve) => {
        resolveWrite = () => resolve("Stored");
      });
    });
    mounted = mountApp(<Secrets />, mock);

    const dialog = await openAddDialog();
    const submit = buttonIn(dialog, "Add secret");
    await act(async () => {
      submit!.click();
    });
    await flushAsync();
    expect(writes).toBe(1);
    expect(reads).toBe(1);

    await advancePastDeadline();

    expect(openSecretsDialog()).not.toBeNull();
    expect(dialog.querySelector("[aria-busy]")?.getAttribute("aria-busy")).toBe("false");
    expect(document.body.innerText).toContain("The secret change did not finish.");
    expect(document.querySelector(".banner.error")).toBeNull();
    expect(document.querySelector(".pane-section")?.getAttribute("aria-busy")).toBe("false");
    expect(resolveWrite).not.toBeNull();

    await act(async () => {
      resolveWrite!();
    });
    await flushAsync();

    expect(reads, "a late write must not start a re-read").toBe(1);
    expect(writes).toBe(1);
    expect(document.querySelector(".banner.error")).toBeNull();
    expect(document.body.innerText).not.toContain("Saved, but the updated list could not be read.");
    expect(document.querySelector(".pane-section")?.getAttribute("aria-busy")).toBe("false");
    expect(dialog.querySelector("[aria-busy]")?.getAttribute("aria-busy")).toBe("false");
    expect(document.body.innerText).toContain("The secret change did not finish.");
    expect(buttonIn(dialog, "Cancel")?.disabled).toBe(false);
  });

  it("closes the set dialog at the deadline when the post-write re-read hangs", async () => {
    vi.useFakeTimers();
    const mock = installTauri();
    let reads = 0;
    mock.handle("list_secrets", () => {
      reads += 1;
      if (reads === 2) return new Promise<SecretListDto>(() => {});
      return secretList([githubRow("****1111")]);
    });
    mock.handle("set_secret", () => "Stored");
    mounted = mountApp(<Secrets />, mock);
    await flushAsync();

    const row = [...document.querySelectorAll<HTMLElement>("article.secret")].find(
      (candidate) => candidate.querySelector("strong")?.textContent === "github",
    );
    expect(row, "no github row").toBeDefined();
    await act(async () => {
      buttonIn(row!, "Set value")!.click();
    });
    await flushAsync();
    const dialog = openSecretsDialog();
    expect(dialog, "Set secret dialog did not open").not.toBeNull();
    await fill("New value", "ghp_new");
    await act(async () => {
      buttonIn(dialog!, "Set secret")!.click();
    });
    await flushAsync();
    expect(reads).toBe(2);
    expect(dialog!.querySelector("[aria-busy]")?.getAttribute("aria-busy")).toBe("true");

    await advancePastDeadline();

    expect(openSecretsDialog()).toBeNull();
    expect(document.body.innerText).toContain("Saved, but the updated list could not be read.");
    expect(document.body.innerText).toContain("****1111");
    expect(document.querySelector(".pane-section")?.getAttribute("aria-busy")).toBe("false");
  });

  it("closes the remove dialog at the deadline when the post-write re-read hangs", async () => {
    vi.useFakeTimers();
    const mock = installTauri();
    let stored = secretList([githubRow("****1111")]);
    let reads = 0;
    mock.handle("list_secrets", () => {
      reads += 1;
      if (reads === 2) return new Promise<SecretListDto>(() => {});
      return structuredClone(stored);
    });
    mock.handle("remove_secret", () => {
      stored = secretList();
      return "Removed";
    });
    mounted = mountApp(<Secrets />, mock);
    await flushAsync();

    const row = [...document.querySelectorAll<HTMLElement>("article.secret")].find(
      (candidate) => candidate.querySelector("strong")?.textContent === "github",
    );
    expect(row, "no github row").toBeDefined();
    await act(async () => {
      buttonIn(row!, "Remove")!.click();
    });
    await flushAsync();
    const dialog = openSecretsDialog();
    expect(dialog, "Remove secret dialog did not open").not.toBeNull();
    await act(async () => {
      buttonIn(dialog!, "Remove secret")!.click();
    });
    await flushAsync();
    expect(reads).toBe(2);
    expect(dialog!.querySelector("[aria-busy]")?.getAttribute("aria-busy")).toBe("true");

    await advancePastDeadline();

    expect(openSecretsDialog()).toBeNull();
    expect(document.body.innerText).toContain("Saved, but the updated list could not be read.");
    // The removal was saved, but the hung re-read leaves the prior list on screen until Refresh succeeds.
    expect(document.body.innerText).toContain("github");
    expect(document.querySelector(".pane-section")?.getAttribute("aria-busy")).toBe("false");

    const retry = document.querySelector<HTMLButtonElement>(".banner.error button");
    expect(retry, "no saved-unread Refresh action").not.toBeNull();
    await act(async () => {
      retry!.click();
    });
    await flushAsync();
    expect(reads).toBe(3);
    expect(document.body.innerText).not.toContain("github");
    expect(document.body.innerText).toContain("The CLI reported no stored secrets.");
    expect(document.body.innerText).not.toContain("Saved, but the updated list could not be read.");
  });

  it("ignores a remove write that resolves after the deadline", async () => {
    vi.useFakeTimers();
    const mock = installTauri();
    let reads = 0;
    let writes = 0;
    let resolveWrite: (() => void) | null = null;
    let stored = secretList([githubRow("****1111")]);
    mock.handle("list_secrets", () => {
      reads += 1;
      if (reads === 2) return new Promise<SecretListDto>(() => {});
      return structuredClone(stored);
    });
    mock.handle("remove_secret", () => {
      writes += 1;
      return new Promise<string>((resolve) => {
        resolveWrite = () => {
          stored = secretList();
          resolve("Removed");
        };
      });
    });
    mounted = mountApp(<Secrets />, mock);
    await flushAsync();

    const row = [...document.querySelectorAll<HTMLElement>("article.secret")].find(
      (candidate) => candidate.querySelector("strong")?.textContent === "github",
    );
    expect(row, "no github row").toBeDefined();
    await act(async () => {
      buttonIn(row!, "Remove")!.click();
    });
    await flushAsync();
    const dialog = openSecretsDialog();
    expect(dialog, "Remove secret dialog did not open").not.toBeNull();
    await act(async () => {
      buttonIn(dialog!, "Remove secret")!.click();
    });
    await flushAsync();
    expect(writes).toBe(1);
    expect(reads).toBe(1);

    await advancePastDeadline();

    expect(openSecretsDialog()).not.toBeNull();
    expect(dialog!.querySelector("[aria-busy]")?.getAttribute("aria-busy")).toBe("false");
    expect(document.body.innerText).toContain("The secret change did not finish.");
    expect(document.querySelector(".banner.error")).toBeNull();
    expect(document.querySelector(".pane-section")?.getAttribute("aria-busy")).toBe("false");
    expect(resolveWrite).not.toBeNull();

    await act(async () => {
      resolveWrite!();
    });
    await flushAsync();

    expect(reads, "a late write must not start a re-read").toBe(1);
    expect(writes).toBe(1);
    expect(document.body.innerText).toContain("github");
    expect(document.querySelector(".banner.error")).toBeNull();
    expect(document.body.innerText).not.toContain("Saved, but the updated list could not be read.");
    expect(document.querySelector(".pane-section")?.getAttribute("aria-busy")).toBe("false");
    expect(dialog!.querySelector("[aria-busy]")?.getAttribute("aria-busy")).toBe("false");
    expect(buttonIn(dialog!, "Cancel")?.disabled).toBe(false);
  });
});
