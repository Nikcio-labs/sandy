import { afterEach, beforeAll, describe, expect, it } from "vite-plus/test";
import { act } from "react";
import type { SettingRecordDto } from "../domain/ipc/settings";
import SandboxSettings from "../features/settings/components/SandboxSettings";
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
