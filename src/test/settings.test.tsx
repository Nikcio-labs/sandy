import { afterEach, beforeAll, describe, expect, it } from "vite-plus/test";
import { act } from "react";
import type { SecretListDto } from "../domain/ipc/secrets";
import type { SettingRecordDto } from "../domain/ipc/settings";
import SandboxSettings from "../features/settings/components/SandboxSettings";
import Secrets from "../features/settings/components/Secrets";
import { realSettingsResponse } from "./fixtureSettings";
import { desktopViewport, installTauri, mountApp, type Mounted } from "./mount";
import { waitFor } from "./wait";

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

    // Chromium empties a number input whose text is non-finite; the shared
    // validator must reject that blank rather than let Apply coerce it.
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
    const record = {
      scope: String(args.scope),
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
      { scope: "global", type: "service", name: MCP_SECRET, secret: "(stored)" },
    ]);
    await waitFor(() => secretRow(MCP_SECRET) !== undefined);

    await clickIn(secretRow(MCP_SECRET)!, "Set value");
    await waitFor(() => labelledControl("New value") !== null);
    await setValue(labelledControl("New value")!, "synthetic-token");
    await clickIn(openDialog()!, "Set secret");

    await waitFor(() => calls.length === 1);
    expect(calls[0]).toEqual({
      command: "set_secret",
      args: { scope: "global", name: MCP_SECRET, value: "synthetic-token" },
    });
    await waitFor(() => openDialog() === null);

    await clickIn(secretRow(MCP_SECRET)!, "Remove");
    await waitFor(() => openDialog() !== null);
    expect(openDialog()?.textContent).toContain(`Remove ${MCP_SECRET}?`);
    await clickIn(openDialog()!, "Remove secret");

    await waitFor(() => calls.length === 2);
    expect(calls[1]).toEqual({
      command: "remove_secret",
      args: { scope: "global", name: MCP_SECRET },
    });
    await waitFor(() => secretRow(MCP_SECRET) === undefined);
  });

  it("keeps an unmanageable listed name visible but read-only", async () => {
    mountSecrets([{ scope: "global", type: "service", name: "a/b", secret: "(stored)" }]);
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
    // A just-closed dialog can still be in the DOM, so target the pane's
    // toolbar button rather than the first "Add secret" anywhere.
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
      args: { scope: "global", name: "mcp:acme:client_secret", value: "synthetic-token" },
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
