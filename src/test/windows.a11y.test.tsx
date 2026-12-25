/** Accessibility scans for the remaining windows and viewport variants: the first-run setup window (its own React root, not the app shell), and the app's narrow layout (≤720px) where the rail collapses to icons. */

import { expect, describe, it, beforeAll, afterAll } from "vite-plus/test";
import { page } from "vite-plus/test/browser";
import BootSplash from "../common/components/BootSplash";
import { SetupWindow } from "../features/setup";
import App from "../App";
import { installTauri, mountApp, type Mounted } from "./mount";
import {
  setupCliMissingResponse,
  setupCompleteResponse,
  setupLoginPendingResponse,
} from "./fixtures";
import { runAxe, formatViolations } from "./axe";
import { settle } from "./wait";
import type { TauriMock } from "./tauri-mock";

let tauri: TauriMock;
let mounted: Mounted | null = null;

beforeAll(() => {
  tauri = installTauri();
});

afterAll(() => {
  mounted?.unmount();
});

const expectNoViolations = async (label: string) => {
  const violations = await runAxe(label);
  expect(violations, `${label}:\n${formatViolations(violations)}`).toEqual([]);
};

describe("Setup window", () => {
  it("setup wizard with pending steps has no violations", async () => {
    tauri.handle("check_setup", () => setupLoginPendingResponse);
    mounted = mountApp(<SetupWindow />, tauri);
    await settle();
    await expectNoViolations("setup wizard");
  }, 90_000);

  it("setup wizard terminal step has no violations", async () => {
    mounted?.unmount();
    tauri.handle("check_setup", () => setupCliMissingResponse);
    mounted = mountApp(<SetupWindow />, tauri);
    await settle();
    await expectNoViolations("setup wizard install step");
  }, 90_000);
});

describe("Narrow layout", () => {
  it("dashboard at phone width has no violations", async () => {
    mounted?.unmount();
    await page.viewport(414, 896);
    tauri.handle("check_setup", () => setupCompleteResponse);
    mounted = mountApp(<App />, tauri);
    await settle();
    await expectNoViolations("dashboard narrow");
    await page.viewport(1280, 800);
  }, 90_000);
});

describe("Boot splash", () => {
  it("main-window splash has no WCAG 2.1 AA violations", async () => {
    mounted?.unmount();
    await page.viewport(300, 300);
    mounted = mountApp(<BootSplash />, tauri);
    // Allow keyframe entrance animations to settle before axe checks contrast.
    await settle(950);
    const status = document.querySelector('[role="status"]');
    expect(status?.textContent).toContain("Getting Sandy ready…");
    expect(document.documentElement.classList.contains("splash-window-root")).toBe(false);
    expect(getComputedStyle(document.body).backgroundColor).toBe("rgb(250, 249, 246)");
    await expectNoViolations("boot splash");
  }, 90_000);

  it("transparent splash toggles root transparency cleanly and has no violations", async () => {
    mounted?.unmount();
    await page.viewport(300, 300);
    mounted = mountApp(<BootSplash transparent />, tauri);
    await settle(950);
    expect(document.documentElement.classList.contains("splash-window-root")).toBe(true);
    expect(getComputedStyle(document.body).backgroundColor).toBe("rgba(0, 0, 0, 0)");
    await expectNoViolations("boot splash transparent");
    mounted.unmount();
    mounted = null;
    expect(document.documentElement.classList.contains("splash-window-root")).toBe(false);
    await page.viewport(1280, 800);
  }, 90_000);
});
