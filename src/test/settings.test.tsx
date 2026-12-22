import { afterEach, beforeAll, describe, expect, it } from "vite-plus/test";
import { act } from "react";
import type { SecretListDto } from "../domain/ipc/secrets";
import type { SettingRecordDto } from "../domain/ipc/settings";
import { listSettings } from "../domain/settings";
import SandboxSettings from "../features/settings/components/SandboxSettings";
import Secrets from "../features/settings/components/Secrets";
import { realSettingsResponse } from "./fixtureSettings";
import { desktopViewport, installTauri, mountApp, type Mounted } from "./mount";
import { settle, waitFor } from "./wait";

const sampleFloat: SettingRecordDto = {
  key: "daemon.log.sampleRatio",
  type: "float",
  description: "A fractional setting used to exercise overflow handling.",
  default: 0.5,
  source: "default",
  value: 0.5,
};

let mounted: Mounted | null = null;

beforeAll(async () => {
  await desktopViewport();
});

afterEach(() => {
  mounted?.unmount();
  mounted = null;
});

const control = (key: string) =>
  document.querySelector<HTMLInputElement | HTMLTextAreaElement>(`[aria-label="${key}"]`);

const settingRow = (key: string) => control(key)?.closest("article");

const feedback = (key: string) =>
  settingRow(key)?.querySelector(".field-feedback.invalid")?.textContent ?? "";

const setValue = async (element: HTMLInputElement | HTMLTextAreaElement, value: string) => {
  await act(async () => {
    const prototype =
      element instanceof HTMLTextAreaElement
        ? HTMLTextAreaElement.prototype
        : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(prototype, "value")?.set?.call(element, value);
    element.dispatchEvent(new Event("input", { bubbles: true }));
  });
};

const clickApply = async (key: string) => {
  const button = [...(settingRow(key)?.querySelectorAll<HTMLButtonElement>("button") ?? [])].find(
    (candidate) => candidate.textContent?.trim() === "Apply",
  );
  expect(button, `no Apply button for ${key}`).toBeDefined();
  await act(async () => {
    button!.click();
  });
};

const switchFor = (key: string) =>
  document.querySelector<HTMLButtonElement>(`button[role="switch"][aria-label="${key}"]`);

const paneButton = (label: string) =>
  [...document.querySelectorAll<HTMLButtonElement>("button")].find((candidate) =>
    (candidate.getAttribute("aria-label") ?? candidate.textContent ?? "").includes(label),
  );

const click = async (element: Element | null | undefined, label: string) => {
  expect(element, `no control ${label}`).toBeDefined();
  await act(async () => {
    (element as HTMLElement).click();
    await settle(20);
  });
};

function mountSettings() {
  const mock = installTauri();
  let settings = [...realSettingsResponse, sampleFloat];
  const calls: { key: string; valueJson: string }[] = [];
  mock.handle("list_settings", () => settings);
  mock.handle("set_setting", (args) => {
    const key = String(args.key);
    const valueJson = String(args.valueJson);
    calls.push({ key, valueJson });
    const value: unknown = JSON.parse(valueJson);
    settings = settings.map((setting) =>
      setting.key === key ? { ...setting, value, source: "override" } : setting,
    );
    return "Updated";
  });
  mounted = mountApp(<SandboxSettings />, mock);
  return calls;
}

describe("sandbox settings edits", () => {
  it("flags a fractional int and does not call set_setting", async () => {
    const calls = mountSettings();
    await waitFor(() => control("daemon.log.maxBackups") !== null);
    const input = control("daemon.log.maxBackups")!;
    expect(input.value).toBe("3");

    await setValue(input, "4.5");
    expect(feedback("daemon.log.maxBackups")).toContain("whole number");
    expect(input.getAttribute("aria-invalid")).toBe("true");

    await clickApply("daemon.log.maxBackups");
    expect(calls).toEqual([]);
    expect(document.querySelector(".banner.error")?.textContent).toContain("whole number");
    expect(input.value).toBe("4.5");
  });

  it("flags overflowed floats and ints that would lose precision before applying", async () => {
    const calls = mountSettings();
    await waitFor(() => control("daemon.log.sampleRatio") !== null);
    const ratio = control("daemon.log.sampleRatio")!;
    const backups = control("daemon.log.maxBackups")!;

    // Chromium empties a number input whose text is non-finite; the shared validator must reject that blank rather than let Apply coerce it.
    await setValue(ratio, "1e999");
    expect(ratio.value).toBe("");
    expect(feedback("daemon.log.sampleRatio")).toContain("Enter a number");
    await clickApply("daemon.log.sampleRatio");
    expect(calls).toEqual([]);

    await setValue(backups, "9007199254740993");
    expect(feedback("daemon.log.maxBackups")).toContain("without rounding");
    await clickApply("daemon.log.maxBackups");
    expect(calls).toEqual([]);
  });

  it("still applies valid numbers and JSON drafts", async () => {
    const calls = mountSettings();
    await waitFor(() => control("daemon.log.maxBackups") !== null);
    const backups = control("daemon.log.maxBackups")!;

    await setValue(backups, "8");
    expect(backups.getAttribute("aria-invalid")).toBeNull();
    await clickApply("daemon.log.maxBackups");
    await waitFor(() => calls.length === 1);
    expect(calls[0]).toEqual({ key: "daemon.log.maxBackups", valueJson: "8" });
    await waitFor(() => control("daemon.log.maxBackups")?.value === "8");

    const json = control("kit.allowedSources")!;
    await setValue(json, "[");
    expect(feedback("kit.allowedSources")).toContain("JSON");
    await clickApply("kit.allowedSources");
    expect(calls).toHaveLength(1);

    await setValue(json, '["docker.io/"]');
    expect(feedback("kit.allowedSources")).toBe("");
    await clickApply("kit.allowedSources");
    await waitFor(() => calls.length === 2);
    expect(calls[1]).toEqual({ key: "kit.allowedSources", valueJson: '["docker.io/"]' });
  });

  it("shows a rejected apply inline on the row and keeps the draft for retry", async () => {
    const mock = installTauri();
    let settings = structuredClone(realSettingsResponse);
    let reject = true;
    const attempts: string[] = [];
    mock.handle("list_settings", () => structuredClone(settings));
    mock.handle("set_setting", (args) => {
      const key = String(args.key);
      attempts.push(key);
      if (reject) throw new Error("sbx rejected the new value (exit 1)");
      const value: unknown = JSON.parse(String(args.valueJson));
      settings = settings.map((setting) =>
        setting.key === key ? { ...setting, value, source: "override" } : setting,
      );
      return "Updated";
    });
    mounted = mountApp(<SandboxSettings />, mock);

    await waitFor(() => control("secret.custom.defaultHeaders") !== null);
    const row = settingRow("secret.custom.defaultHeaders")!;
    const textarea = control("secret.custom.defaultHeaders")!;
    const draft = '["Authorization","X-Api-Key"]';
    await setValue(textarea, draft);
    await clickApply("secret.custom.defaultHeaders");

    await waitFor(() => row.querySelector(".banner.error") !== null);
    const alert = row.querySelector(".banner.error")!;
    expect(alert.getAttribute("role")).toBe("alert");
    expect(alert.textContent).toContain("The settings change could not be applied.");
    expect(alert.textContent).toContain("sbx rejected the new value (exit 1)");
    expect(document.querySelectorAll(".banner.error")).toHaveLength(1);
    expect(control("secret.custom.defaultHeaders")!.value).toBe(draft);
    expect(
      [...row.querySelectorAll("button")].some((button) => button.textContent?.trim() === "Apply"),
    ).toBe(true);
    expect(attempts).toEqual(["secret.custom.defaultHeaders"]);

    reject = false;
    await clickApply("secret.custom.defaultHeaders");
    await waitFor(() => attempts.length === 2);
    await waitFor(() => row.querySelector(".banner.error") === null);
    await waitFor(() => row.textContent?.includes("override") === true);
    expect(JSON.parse(control("secret.custom.defaultHeaders")!.value)).toEqual([
      "Authorization",
      "X-Api-Key",
    ]);
  });
});

describe("sandbox settings re-read after a write", () => {
  it("issues a fresh read after a toggle and ignores a superseded slow refresh", async () => {
    const mock = installTauri();
    let settings = realSettingsResponse.map((setting) => ({ ...setting }));
    const calls: { key: string; valueJson: string }[] = [];
    let reads = 0;
    mock.handle("list_settings", () => {
      reads += 1;
      if (reads === 1) return structuredClone(settings);
      const snapshot = structuredClone(settings);
      // The pre-write manual refresh answers from its older snapshot on a cold read; the post-write read is warm. The slower read must not win.
      const delay = reads === 2 ? 500 : 10;
      return new Promise((resolve) => setTimeout(() => resolve(snapshot), delay));
    });
    mock.handle("set_setting", (args) => {
      const key = String(args.key);
      const valueJson = String(args.valueJson);
      calls.push({ key, valueJson });
      const value: unknown = JSON.parse(valueJson);
      settings = settings.map((setting) =>
        setting.key === key ? { ...setting, value, source: "override" } : setting,
      );
      return "Updated";
    });
    mounted = mountApp(<SandboxSettings />, mock);

    await waitFor(() => switchFor("claude.chrome") !== null);
    expect(switchFor("claude.chrome")!.getAttribute("aria-checked")).toBe("false");

    await click(paneButton("Refresh"), "Refresh");
    await click(switchFor("claude.chrome"), "claude.chrome switch");
    await waitFor(() => calls.length === 1);

    // The post-write read finishes while the pre-write refresh is outstanding.
    await waitFor(() => switchFor("claude.chrome")?.getAttribute("aria-checked") === "true");
    expect(reads).toBe(3);
    expect(calls[0]).toEqual({ key: "claude.chrome", valueJson: "true" });

    // Let the slow, pre-write response land: it is superseded and ignored.
    await settle(600);
    expect(switchFor("claude.chrome")!.getAttribute("aria-checked")).toBe("true");
  }, 90_000);

  it("keeps manual refresh reads deduped onto one CLI call", async () => {
    const mock = installTauri();
    let reads = 0;
    let release: (() => void) | null = null;
    mock.handle("list_settings", () => {
      reads += 1;
      if (reads === 1) return structuredClone(realSettingsResponse);
      return new Promise((resolve) => {
        release = () => resolve(structuredClone(realSettingsResponse));
      });
    });
    mounted = mountApp(<SandboxSettings />, mock);
    await waitFor(() => switchFor("claude.chrome") !== null);

    // Another surface starts a list read; pressing Refresh must join it rather than spawn a second CLI run.
    const overlapping = listSettings();
    await click(paneButton("Refresh"), "Refresh");
    expect(reads).toBe(2);

    release!();
    await act(async () => {
      await overlapping;
      await settle(20);
    });
    expect(reads).toBe(2);
    await waitFor(
      () => document.querySelector(".pane-section")?.getAttribute("aria-busy") === "false",
    );
  }, 90_000);

  it("reports a saved toggle whose re-read failed without claiming the write failed", async () => {
    const mock = installTauri();
    let settings = realSettingsResponse.map((setting) => ({ ...setting }));
    let reads = 0;
    mock.handle("list_settings", () => {
      reads += 1;
      if (reads === 2) throw new Error("sbx settings ls timed out");
      return structuredClone(settings);
    });
    mock.handle("set_setting", (args) => {
      const key = String(args.key);
      const value: unknown = JSON.parse(String(args.valueJson));
      settings = settings.map((setting) =>
        setting.key === key ? { ...setting, value, source: "override" } : setting,
      );
      return "Updated";
    });
    mounted = mountApp(<SandboxSettings />, mock);

    await waitFor(() => switchFor("claude.chrome") !== null);
    await click(switchFor("claude.chrome"), "claude.chrome switch");

    await waitFor(() =>
      document.body.innerText.includes("Saved, but the updated list could not be read."),
    );
    const row = switchFor("claude.chrome")!.closest("article")!;
    expect(row.textContent).toContain("Saved, but the updated list could not be read.");
    expect(row.querySelector(".banner.error")?.getAttribute("role")).toBe("alert");
    expect(document.body.innerText).not.toContain("The settings change could not be applied.");
    // The prior list stays, so the switch still renders the pre-write value.
    expect(switchFor("claude.chrome")!.getAttribute("aria-checked")).toBe("false");
    expect(document.body.innerText).toContain("sbx settings ls timed out");
    expect(reads).toBe(2);

    await click(paneButton("Refresh"), "Refresh");
    await waitFor(() => switchFor("claude.chrome")?.getAttribute("aria-checked") === "true");
    expect(document.body.innerText).not.toContain("Saved, but the updated list could not be read.");
  }, 90_000);
});

const MCP_SECRET = "mcp:verify-7cedf256:header-context7_api_key:endpoint";

const secretRow = (name: string) =>
  [...document.querySelectorAll<HTMLElement>("article.secret")].find(
    (row) => row.querySelector("strong")?.textContent === name,
  );

const buttonIn = (root: ParentNode, label: string) =>
  [...root.querySelectorAll<HTMLButtonElement>("button")].find(
    (button) => button.textContent?.trim() === label,
  );

const clickIn = async (root: ParentNode, label: string) => {
  const button = buttonIn(root, label);
  expect(button, `no button labelled ${label}`).toBeDefined();
  await act(async () => {
    button!.click();
  });
};

const labelledControl = (label: string) => {
  const field = [...document.querySelectorAll("label")].find((candidate) =>
    candidate.textContent?.includes(label),
  );
  return (field?.control ?? null) as HTMLInputElement | null;
};

const openDialog = () => document.querySelector<HTMLDialogElement>("dialog[open]");

function mountSecrets(initial: SecretListDto["secrets"]) {
  const mock = installTauri();
  let secrets = structuredClone(initial);
  const calls: { command: string; args: Record<string, unknown> }[] = [];
  mock.handle("list_secrets", () => ({
    secrets: structuredClone(secrets),
    customSecrets: [],
    shadowedServices: [],
    envOnlyCount: 0,
  }));
  mock.handle("set_secret", (args) => {
    calls.push({ command: "set_secret", args });
    const scope = String(args.scope);
    const record: SecretListDto["secrets"][number] = {
      scope,
      scopeKind: scope === "global" ? "global" : "sandbox",
      type: "service",
      name: String(args.name),
      secret: "(stored)",
    };
    const index = secrets.findIndex(
      (secret) => secret.scope === record.scope && secret.name === record.name,
    );
    if (index === -1) secrets.push(record);
    else secrets[index] = record;
    return "Stored";
  });
  mock.handle("remove_secret", (args) => {
    calls.push({ command: "remove_secret", args });
    secrets = secrets.filter(
      (secret) => secret.scope !== args.scope || secret.name !== args.name,
    );
    return "Removed";
  });
  mounted = mountApp(<Secrets />, mock);
  return calls;
}

describe("secrets pane names", () => {
  it("forwards an MCP-managed name unchanged when setting and removing", async () => {
    const calls = mountSecrets([
      { scope: "global", scopeKind: "global", type: "service", name: MCP_SECRET, secret: "(stored)" },
    ]);
    await waitFor(() => secretRow(MCP_SECRET) !== undefined);

    await clickIn(secretRow(MCP_SECRET)!, "Set value");
    await waitFor(() => labelledControl("New value") !== null);
    await setValue(labelledControl("New value")!, "synthetic-token");
    await clickIn(openDialog()!, "Set secret");

    await waitFor(() => calls.length === 1);
    expect(calls[0]).toEqual({
      command: "set_secret",
      args: {
        secretType: "service",
        scope: "global",
        name: MCP_SECRET,
        value: "synthetic-token",
      },
    });
    await waitFor(() => openDialog() === null);

    await clickIn(secretRow(MCP_SECRET)!, "Remove");
    await waitFor(() => openDialog() !== null);
    expect(openDialog()?.textContent).toContain(`Remove ${MCP_SECRET}?`);
    await clickIn(openDialog()!, "Remove secret");

    await waitFor(() => calls.length === 2);
    expect(calls[1]).toEqual({
      command: "remove_secret",
      args: { secretType: "service", scope: "global", name: MCP_SECRET },
    });
    await waitFor(() => secretRow(MCP_SECRET) === undefined);
  });

  it("keeps an unmanageable listed name visible but read-only", async () => {
    mountSecrets([
      { scope: "global", scopeKind: "global", type: "service", name: "a/b", secret: "(stored)" },
    ]);
    await waitFor(() => secretRow("a/b") !== undefined);

    const row = secretRow("a/b")!;
    expect(buttonIn(row, "Set value")?.disabled).toBe(true);
    expect(buttonIn(row, "Remove")?.disabled).toBe(true);
    expect(row.textContent).toContain("sbx secret rm");
  });
});

describe("add secret names", () => {
  const toolbarButton = (label: string) =>
    [...document.querySelectorAll<HTMLButtonElement>("button")].find(
      (button) => !button.closest("dialog") && button.textContent?.trim() === label,
    );

  const fillAddDialog = async (name: string) => {
    // A just-closed dialog can still be in the DOM, so target the pane's toolbar button rather than the first "Add secret" anywhere.
    const open = toolbarButton("Add secret");
    expect(open, "no Add secret button").toBeDefined();
    await act(async () => {
      open!.click();
    });
    await waitFor(() => openDialog() !== null);
    await setValue(labelledControl("Scope")!, "global");
    await setValue(labelledControl("Secret name")!, name);
    await setValue(labelledControl("New value")!, "synthetic-token");
  };

  it("accepts an MCP-managed name", async () => {
    const calls = mountSecrets([]);
    await waitFor(() => toolbarButton("Add secret")?.disabled === false);
    await fillAddDialog("mcp:acme:client_secret");

    const submit = buttonIn(openDialog()!, "Add secret");
    expect(submit?.disabled).toBe(false);
    await clickIn(openDialog()!, "Add secret");

    await waitFor(() => calls.length === 1);
    expect(calls[0]).toEqual({
      command: "set_secret",
      args: {
        secretType: "service",
        scope: "global",
        name: "mcp:acme:client_secret",
        value: "synthetic-token",
      },
    });
  });

  it("rejects flag-shaped and whitespace names", async () => {
    const calls = mountSecrets([]);
    await waitFor(() => toolbarButton("Add secret")?.disabled === false);

    for (const name of ["--sandbox", "a b"]) {
      await fillAddDialog(name);
      expect(buttonIn(openDialog()!, "Add secret")?.disabled).toBe(true);
      expect(openDialog()?.querySelector(".field-feedback.invalid")?.textContent).toContain(
        "start with a letter or digit",
      );
      await clickIn(openDialog()!, "Cancel");
      await waitFor(() => document.querySelector("dialog") === null);
    }
    expect(calls).toEqual([]);
  });
});
