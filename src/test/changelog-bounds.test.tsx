import { expect, describe, it, beforeAll, afterEach } from "vite-plus/test";
import { act } from "react";
import Updates from "../features/updates/components/Updates";
import { installTauri, mountApp, desktopViewport, type Mounted } from "./mount";
import { waitFor, settle } from "./wait";
import type { TauriMock } from "./tauri-mock";

let tauri: TauriMock;
let mounted: Mounted | null = null;

beforeAll(() => {
  tauri = installTauri();
  void desktopViewport();
});

afterEach(() => {
  mounted?.unmount();
  mounted = null;
});

async function openChangelog(body: string): Promise<HTMLDialogElement> {
  tauri.handle("plugin:updater|check", () => ({
    rid: 1,
    currentVersion: "0.1.0",
    version: "0.2.0",
    date: "2026-12-12T00:00:00.000Z",
    body,
  }));
  mounted = mountApp(<Updates />, tauri);

  const findButton = (label: string) =>
    [...document.querySelectorAll<HTMLButtonElement>("button")].find((button) =>
      button.textContent?.includes(label),
    );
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
  return document.querySelector<HTMLDialogElement>("dialog[open]")!;
}

describe("ChangelogDialog recursion bounds", () => {
  it("stays mounted and preserves line breaks as plain text on deeply nested blockquotes", async () => {
    const hostile = `${">".repeat(3_351)}first\n<img src=x onerror=alert(1)>`;
    const dialog = await openChangelog(hostile);
    const body = dialog.querySelector(".changelog-body-plain");
    expect(body).not.toBeNull();
    expect(body?.querySelector("img")).toBeNull();
    expect(body?.textContent).toBe(hostile);
    expect(getComputedStyle(body!).whiteSpace).toBe("pre-wrap");
  }, 30_000);

  it("stays mounted as plain text on deeply nested inline emphasis", async () => {
    const hostile = `${"*".repeat(3_000)}x${"*".repeat(3_000)}`;
    const dialog = await openChangelog(hostile);
    const body = dialog.querySelector(".changelog-body-plain");
    expect(body).not.toBeNull();
    expect(body?.querySelector("strong, em")).toBeNull();
    expect(body?.textContent).toBe(hostile);
  }, 30_000);
});
