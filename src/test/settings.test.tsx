import { afterEach, beforeAll, describe, expect, it } from "vite-plus/test";
import { act } from "react";
import type { SettingRecordDto } from "../domain/ipc/settings";
import { listSettings } from "../domain/settings";
import SandboxSettings from "../features/settings/components/SandboxSettings";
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
      // The pre-write manual refresh answers from its older snapshot on a cold
      // read; the post-write read is warm. The slower read must not win.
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

    // Another surface starts a list read; pressing Refresh must join it rather
    // than spawn a second CLI run.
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
