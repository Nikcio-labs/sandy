/**
 * The update download bar must reflect partial progress without relying on an
 * inline style: the desktop build serves `style-src 'self'`, which blocks
 * style attributes, so the old transform-driven fill always rendered full.
 */

import { describe, expect, it } from "vite-plus/test";
import { act } from "react";
import { Updates } from "../features/updates";
import { installTauri, mountApp, type Mounted } from "./mount";
import { waitFor, settle } from "./wait";
import type { TauriMock } from "./tauri-mock";

interface UpdateChannel {
  onmessage?: (
    event:
      | { event: "Started"; data: { contentLength?: number } }
      | { event: "Progress"; data: { chunkLength: number } }
      | { event: "Finished" },
  ) => void;
}

/**
 * Install an updater whose download reports the given bytes and then stays in
 * flight, so the assertions observe the same partial state a user sees while
 * chunks are still arriving.
 */
function updateMock(contentLength: number | undefined, chunkLength: number): TauriMock {
  const mock = installTauri();
  mock.handle("plugin:updater|check", () => ({
    rid: 1,
    currentVersion: "0.1.0",
    version: "9.9.9",
    body: null,
  }));
  mock.handle("plugin:updater|download_and_install", (args) => {
    const channel = args.onEvent as UpdateChannel | undefined;
    channel?.onmessage?.({ event: "Started", data: { contentLength } });
    channel?.onmessage?.({ event: "Progress", data: { chunkLength } });
    return new Promise<void>(() => {});
  });
  return mock;
}

const click = async (label: string) => {
  const button = [...document.querySelectorAll<HTMLButtonElement>("button")].find((candidate) =>
    candidate.textContent?.includes(label),
  );
  expect(button, `no button labelled ${label}`).toBeDefined();
  await act(async () => {
    button!.click();
    await settle();
  });
};

/**
 * The card checks once per app session, and test files share one page, so a
 * later test may mount with the automatic check already spent.
 */
async function startDownload(): Promise<Mounted> {
  const mounted = mountApp(<Updates />, updateMock(1000, 420));
  await waitFor(() => document.querySelector("button") !== null);
  if (!document.body.innerText.includes("Download update")) {
    await click("Check for updates");
  }
  await waitFor(() => document.body.innerText.includes("Download update"));
  await click("Download update");
  await waitFor(() => document.querySelector(".update-progress .progress-track") !== null);
  return mounted;
}

/** Width of the painted fill as a fraction of the whole bar. */
function progressValue(): number {
  const bar = document.querySelector<HTMLProgressElement>(".update-progress .progress-track");
  return bar?.value ?? -1;
}

describe("update download progress", () => {
  it("paints a partial download from a value attribute, not an inline style", async () => {
    const mounted = await startDownload();
    try {
      await waitFor(() => progressValue() === 42);
      const bar = document.querySelector<HTMLProgressElement>(".update-progress .progress-track")!;
      expect(bar.tagName).toBe("PROGRESS");
      expect(bar.getAttribute("role")).toBe("progressbar");
      expect(bar.getAttribute("aria-label")).toBe("Update download progress");
      expect(bar.max).toBe(100);
      expect(bar.value).toBe(42);
      expect(bar.getAttribute("aria-valuenow")).toBe("42");
      // The old markup drove the fill with style={{ transform: ... }}, which
      // the packaged CSP blocks. Nothing in this block may set a style attribute.
      expect(document.querySelector(".update-progress [style]")).toBeNull();
    } finally {
      mounted.unmount();
    }
  }, 90_000);

  it("keeps the label and shows an empty bar when the total is unknown", async () => {
    const mounted = mountApp(<Updates />, updateMock(undefined, 420));
    try {
      await waitFor(() => document.querySelector("button") !== null);
      if (!document.body.innerText.includes("Download update")) {
        await click("Check for updates");
      }
      await waitFor(() => document.body.innerText.includes("Download update"));
      await click("Download update");
      await waitFor(() => document.querySelector(".update-progress") !== null);
      const bar = document.querySelector<HTMLProgressElement>(".update-progress .progress-track")!;
      expect(bar.value).toBe(0);
      expect(document.querySelector(".update-progress")!.textContent).toContain("Downloading…");
      expect(document.querySelector(".update-progress")!.textContent).not.toContain("%");
      expect(document.querySelector(".update-progress [style]")).toBeNull();
    } finally {
      mounted.unmount();
    }
  }, 90_000);
});
