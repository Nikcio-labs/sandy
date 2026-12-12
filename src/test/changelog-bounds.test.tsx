/**
 * The update manifest's release notes are the unsigned GitHub release body.
 * `marked` recurses once per nesting level, `DOMPurify` walks the resulting
 * tree, and both run inside the changelog dialog's render on the webview's
 * only JS thread. A small crafted note must therefore not throw (React would
 * unmount the whole app root) or block the dialog for an unbounded time.
 */

import { afterEach, beforeAll, describe, expect, it } from "vite-plus/test";
import { act } from "react";
import Updates from "../features/updates/components/Updates";
import { installTauri, mountApp, type Mounted } from "./mount";
import { waitFor } from "./wait";
import type { TauriMock } from "./tauri-mock";

// 3,352 bytes of blockquote markers. This is the minimal `>` run that exhausts
// the stack of marked's recursive blockquote tokenizer.
const crashingNotes = ">".repeat(3_351) + "x";
// ~12 KB built from deep nesting plus a long line: the depth × line-length
// shape that blocks the UI thread even though the note is small.
const slowNotes = ">".repeat(500) + " " + " ".repeat(11_500);
// The same nesting depth without any repeated marker: 355 indented list levels
// cost only two bytes per level, so a bound that counts markers misses it.
const indentedNotes = Array.from({ length: 355 }, (_, depth) => "  ".repeat(depth) + "- x").join(
  "\n",
);

let tauri: TauriMock;
let mounted: Mounted | null = null;

beforeAll(() => {
  tauri = installTauri();
});

afterEach(() => {
  try {
    mounted?.unmount();
  } catch {
    // The failing pre-fix render already unmounted the root.
  }
  mounted = null;
});

/** Mount the real Updates card with `notes` available, then click See changes. */
async function openChangelog(notes: string) {
  tauri.handle("plugin:updater|check", () => ({
    rid: 1,
    currentVersion: "0.1.0",
    version: "9.9.9",
    body: notes,
  }));
  mounted = mountApp(<Updates />, tauri);
  // The card checks once per app session; a later mount starts idle, so a
  // manual check is what a user would press to see the second payload.
  await waitFor(
    () =>
      document.body.innerText.includes("Download update") ||
      document.body.innerText.includes("Check for updates"),
  );
  if (!document.body.innerText.includes("Download update")) {
    await act(async () => {
      const check = [...document.querySelectorAll("button")].find((candidate) =>
        candidate.textContent?.includes("Check for updates"),
      );
      check?.click();
    });
    await waitFor(() => document.body.innerText.includes("Download update"));
  }

  let error: unknown = null;
  const start = performance.now();
  try {
    await act(async () => {
      const button = [...document.querySelectorAll("button")].find((candidate) =>
        candidate.textContent?.includes("See changes"),
      );
      expect(button).toBeDefined();
      button?.click();
    });
  } catch (caught) {
    error = caught;
  }
  return { error, elapsed: performance.now() - start };
}

describe("release notes render bounds", () => {
  it("keeps the app and dialog mounted for a note that exhausts marked's stack", async () => {
    const { error, elapsed } = await openChangelog(crashingNotes);

    expect(error).toBeNull();
    expect(elapsed).toBeLessThan(2_000);
    expect(document.querySelector("dialog")).not.toBeNull();
    expect(document.querySelector(".changelog-body")).not.toBeNull();
    expect(document.body.textContent).toContain("Sandy 9.9.9");
    // Notes beyond the parse limits are shown literally instead of parsed.
    expect(document.querySelector(".changelog-body blockquote")).toBeNull();
    expect(document.querySelector(".changelog-body")?.textContent).toContain(">".repeat(100));
  });

  it("shows a deep-quote note as plain text within a bounded time", async () => {
    const { error, elapsed } = await openChangelog(slowNotes);

    expect(error).toBeNull();
    expect(elapsed).toBeLessThan(2_000);
    expect(document.querySelector("dialog")).not.toBeNull();
    expect(document.querySelector(".changelog-body blockquote")).toBeNull();
  });

  it("bounds nesting built from indentation rather than markers", async () => {
    const { error, elapsed } = await openChangelog(indentedNotes);

    expect(error).toBeNull();
    expect(elapsed).toBeLessThan(2_000);
    expect(document.querySelector("dialog")).not.toBeNull();
    expect(document.querySelectorAll(".changelog-body ul")).toHaveLength(0);
  });
});
