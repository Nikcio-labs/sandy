/** The changelog dialog renders inside the Updates card. The card's heading rules would reach the dialog's chrome because the native dialog is still a DOM child of the card, so the close control must float in the panel's top-right corner rather than sit in the card-style heading row — and it must stay there while long release notes scroll inside the dialog. */

import { expect, describe, it, beforeAll, afterEach, afterAll } from "vite-plus/test";
import { act } from "react";
import { page } from "vite-plus/test/browser";
import Updates from "../features/updates/components/Updates";
import { installTauri, mountApp, desktopViewport, type Mounted } from "./mount";
import { waitFor, settle, waitForEntrance } from "./wait";
import type { TauriMock } from "./tauri-mock";

let tauri: TauriMock;
let mounted: Mounted | null = null;

beforeAll(() => {
  tauri = installTauri();
});

afterEach(() => {
  mounted?.unmount();
  mounted = null;
});

afterAll(async () => {
  await desktopViewport();
});

const findButton = (label: string) =>
  [...document.querySelectorAll<HTMLButtonElement>("button")].find((button) =>
    button.textContent?.includes(label),
  );

async function openChangelog(notes: string, version = "0.2.0"): Promise<HTMLDialogElement> {
  tauri.handle("plugin:updater|check", () => ({
    rid: 1,
    currentVersion: "0.1.0",
    version,
    date: "2026-12-12T00:00:00.000Z",
    body: notes,
  }));
  mounted = mountApp(<Updates />, tauri);

  await waitFor(
    () => findButton("See changes") !== undefined || findButton("Check for updates") !== undefined,
  );
  if (findButton("See changes") === undefined) {
    await act(async () => {
      findButton("Check for updates")!.click();
      await settle();
    });
    await waitFor(() => findButton("See changes") !== undefined);
  }
  await act(async () => {
    findButton("See changes")!.click();
    await settle();
  });
  await waitFor(() => document.querySelector("dialog[open]") !== null);
  await waitForEntrance();
  return document.querySelector<HTMLDialogElement>("dialog[open]")!;
}

const closeButton = (dialog: HTMLDialogElement) =>
  dialog.querySelector<HTMLButtonElement>(":scope > button.dialogclose");

const longNotes = [
  "# Notes",
  ...Array.from({ length: 60 }, (_, index) => `- Item ${index} ${"long text ".repeat(8)}`),
  "```",
  ...Array.from({ length: 20 }, (_, index) => `line ${index}`),
  "```",
].join("\n");

describe("ChangelogDialog layout", () => {
  it("keeps the close button in the dialog's top-right corner clear of the title", async () => {
    for (const [width, height] of [
      [1280, 800],
      [600, 480],
    ] as const) {
      await page.viewport(width, height);
      const dialog = await openChangelog(
        ["## What's new", "", "- Faster sandbox refreshes"].join("\n"),
        "10.20.30-beta.1234567890",
      );
      const close = closeButton(dialog);
      expect(close, "close button must be a direct child of the dialog").not.toBeNull();
      expect(close!.getAttribute("aria-label")).toBe("Close changelog");
      expect(
        dialog.querySelector(".sectionhead"),
        "card heading styles must not wrap the title",
      ).toBeNull();

      const panel = dialog.getBoundingClientRect();
      const button = close!.getBoundingClientRect();
      const title = dialog.querySelector("h2")!.getBoundingClientRect();
      // The shared .dialogclose placement insets the button 12px from the panel.
      expect(panel.right - button.right).toBeLessThanOrEqual(16);
      expect(button.top - panel.top).toBeLessThanOrEqual(20);
      expect(title.right).toBeLessThan(button.left);
      expect(getComputedStyle(dialog.querySelector("h2")!).fontSize).toBe("25px");
      mounted?.unmount();
      mounted = null;
    }
  }, 30_000);

  it("stays in the viewport while long release notes scroll", async () => {
    for (const [width, height] of [
      [1280, 800],
      [600, 480],
    ] as const) {
      await page.viewport(width, height);
      const dialog = await openChangelog(longNotes);
      const close = closeButton(dialog)!;
      const body = dialog.querySelector<HTMLDivElement>(".changelog-body")!;
      expect(body.scrollHeight).toBeGreaterThan(body.clientHeight);
      expect(dialog.scrollTop).toBe(0);

      body.scrollTop = 600;
      await settle(50);
      expect(body.scrollTop).toBeGreaterThan(0);

      const panel = dialog.getBoundingClientRect();
      const button = close.getBoundingClientRect();
      expect(button.top - panel.top).toBeLessThanOrEqual(20);
      expect(panel.right - button.right).toBeLessThanOrEqual(16);
      expect(button.top).toBeGreaterThanOrEqual(0);
      expect(button.bottom).toBeLessThanOrEqual(window.innerHeight);
      expect(button.top).toBeGreaterThanOrEqual(panel.top);
      expect(button.bottom).toBeLessThanOrEqual(panel.bottom);
      const hit = document.elementFromPoint(
        button.left + button.width / 2,
        button.top + button.height / 2,
      );
      expect(hit === close || close.contains(hit)).toBe(true);

      // Focusing the pinned control must not drag the notes back to the top.
      const scrollTop = body.scrollTop;
      await act(async () => {
        close.focus();
        await settle(20);
      });
      expect(document.activeElement).toBe(close);
      expect(body.scrollTop).toBe(scrollTop);

      await act(async () => {
        close.click();
        await settle();
      });
      await waitFor(() => document.querySelector("dialog[open]") === null);
      mounted?.unmount();
      mounted = null;
    }
  }, 30_000);
});
