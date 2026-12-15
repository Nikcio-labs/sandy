/**
 * App-level accessibility scans: the full shell with real pages mounted and
 * every Tauri command answered by fixtures, so axe judges what a user runs —
 * the dashboard, templates, settings, and the modal dialogs layered over
 * them — against WCAG 2.1 AA.
 *
 * Zero violations is the bar. A failure lists every node per rule, sorted by
 * impact, so the output reads as a fix list.
 */

import { expect, describe, it, beforeAll, afterAll } from "vite-plus/test";
import { act } from "react";
import App from "../App";
import { installTauri, mountApp, desktopViewport, type Mounted } from "./mount";
import { runAxe, formatViolations } from "./axe";
import { settle, waitFor } from "./wait";
import { sandboxRows, setupCompleteResponse, setupImagePasteOffResponse } from "./fixtures";
import type { TauriMock } from "./tauri-mock";

let tauri: TauriMock;
let mounted: Mounted | null = null;

beforeAll(() => {
  tauri = installTauri();
  void desktopViewport();
});

afterAll(() => {
  mounted?.unmount();
});

const expectNoViolations = async (label: string) => {
  const violations = await runAxe(label);
  expect(violations, `${label}:\n${formatViolations(violations)}`).toEqual([]);
};

describe("App (shell + dashboard)", () => {
  it("dashboard has no WCAG 2.1 AA violations", async () => {
    mounted = mountApp(<App />, tauri);
    await settle(300);
    await expectNoViolations("dashboard");
  }, 90_000);

  it("dashboard with a first-load error has no violations", async () => {
    mounted?.unmount();
    tauri.handle("sandboxes", () => {
      throw new Error("the sandbox daemon is not reachable");
    });
    mounted = mountApp(<App />, tauri);
    await settle(300);
    await expectNoViolations("dashboard error");
  }, 90_000);

  it("dashboard with stale rows after a failed refresh has no violations", async () => {
    mounted?.unmount();
    tauri.handle("check_setup", () => setupCompleteResponse);
    tauri.handle("get_preferences", () => ({ clipboard_tip_dismissed: true }));
    tauri.handle("sandboxes", () => sandboxRows);
    mounted = mountApp(<App />, tauri);
    await waitFor(() => document.querySelectorAll(".row").length === 2);

    tauri.handle("sandboxes", () => {
      throw new Error("The daemon went away.");
    });
    await act(async () => {
      window.dispatchEvent(new Event("focus"));
    });
    await waitFor(() => document.querySelector(".status-strip") !== null);
    const strip = document.querySelector(".status-strip");
    expect(strip?.getAttribute("role")).toBe("status");
    expect(document.querySelectorAll(".row").length).toBe(2);
    await expectNoViolations("dashboard stale rows");
  }, 90_000);

  it("clipboard tip has no violations", async () => {
    mounted?.unmount();
    tauri.handle("sandboxes", () => []);
    tauri.handle("check_setup", () => setupImagePasteOffResponse);
    tauri.handle("get_preferences", () => ({ clipboard_tip_dismissed: false }));
    mounted = mountApp(<App />, tauri);
    await waitFor(() => document.querySelector(".clipboard-tip") !== null);
    await expectNoViolations("clipboard tip");
  }, 90_000);
});
