/**
 * The changelog dialog renders inside the Updates card. The card's heading
 * rules would reach the dialog's chrome because the native dialog is still a
 * DOM child of the card, so the close control must float in the panel's
 * top-right corner rather than sit in the card-style heading row.
 */

import { expect, describe, it, beforeAll, afterAll } from "vite-plus/test";
import { act } from "react";
import Updates from "../features/updates/components/Updates";
import { installTauri, mountApp, desktopViewport, type Mounted } from "./mount";
import { waitFor, settle, waitForEntrance } from "./wait";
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

describe("ChangelogDialog header", () => {
  it("keeps the close button in the dialog's top-right corner", async () => {
    tauri.handle("plugin:updater|check", () => ({
      rid: 1,
      currentVersion: "0.1.0",
      version: "0.2.0",
      date: "2026-12-12T00:00:00.000Z",
      body: ["## What's new", "", "- Faster sandbox refreshes"].join("\n"),
    }));
    mounted = mountApp(<Updates />, tauri);

    const seeChanges = () =>
      [...document.querySelectorAll<HTMLButtonElement>("button")].find((button) =>
        button.textContent?.includes("See changes"),
      );
    await waitFor(() => seeChanges() !== undefined);
    await act(async () => {
      seeChanges()!.click();
      await settle();
    });
    await waitForEntrance();

    const dialog = document.querySelector("dialog")!;
    const close = dialog.querySelector<HTMLButtonElement>(":scope > button.dialogclose");
    expect(close, "close button must be a direct child of the dialog").not.toBeNull();
    expect(close!.getAttribute("aria-label")).toBe("Close changelog");
    expect(
      dialog.querySelector(".sectionhead"),
      "card heading styles must not wrap the title",
    ).toBeNull();

    const panel = dialog.getBoundingClientRect();
    const button = close!.getBoundingClientRect();
    // The shared .dialogclose placement insets the button 12px from the panel.
    expect(panel.right - button.right).toBeLessThanOrEqual(16);
    expect(button.top - panel.top).toBeLessThanOrEqual(20);
    expect(getComputedStyle(dialog.querySelector("h2")!).fontSize).toBe("25px");
  }, 30_000);
});
