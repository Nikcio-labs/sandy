/**
 * Releasing the row before the follow-up read makes a second click possible
 * while that read is still in flight. That duplicate action must behave like
 * any other action: no unhandled rejection, and the list read still lands.
 */

import { afterEach, beforeAll, describe, expect, it } from "vite-plus/test";
import { act } from "react";
import App from "../App";
import { sandboxRows } from "./fixtures";
import { desktopViewport, installTauri, mountApp, type Mounted } from "./mount";
import { settle, waitFor } from "./wait";

let mounted: Mounted | null = null;

beforeAll(async () => {
  await desktopViewport();
});

afterEach(() => {
  mounted?.unmount();
  mounted = null;
});

const accessibleName = (candidate: Element) =>
  candidate.getAttribute("aria-label") ?? candidate.textContent ?? "";

const experimentsAction = () => {
  const row = [...document.querySelectorAll<HTMLElement>(".rows .row")].find((candidate) =>
    candidate.textContent?.includes("experiments"),
  );
  return row?.querySelector<HTMLButtonElement>(".rowaction button") ?? null;
};

describe("dashboard post-action read", () => {
  it("tolerates a second action while the follow-up read is in flight", async () => {
    const unhandled: unknown[] = [];
    const onUnhandled = (event: PromiseRejectionEvent) => {
      unhandled.push(event.reason);
      event.preventDefault();
    };
    window.addEventListener("unhandledrejection", onUnhandled);

    const mock = installTauri();
    let reads = 0;
    let release: (() => void) | null = null;
    mock.handle("sandboxes", () => {
      reads += 1;
      // The first load renders; the read after the first action is held open.
      if (reads === 1) return sandboxRows;
      if (reads === 2) {
        return new Promise((resolve) => {
          release = () => resolve(sandboxRows);
        });
      }
      return sandboxRows;
    });
    let starts = 0;
    mock.handle("start_sandbox", () => {
      starts += 1;
      return "Started";
    });
    mounted = mountApp(<App />, mock);

    await waitFor(() => experimentsAction() !== null);
    expect(experimentsAction()!.disabled).toBe(false);

    await act(async () => {
      experimentsAction()!.click();
      await settle(50);
    });
    await waitFor(() => document.body.innerText.includes("Started experiments."));
    expect(starts).toBe(1);
    await waitFor(() => reads === 2);

    // The row is usable again while the follow-up read is still pending.
    expect(experimentsAction()!.disabled).toBe(false);
    await act(async () => {
      experimentsAction()!.click();
      await settle(50);
    });
    await waitFor(() => starts === 2);
    expect(accessibleName(experimentsAction()!)).toContain("Start experiments");

    await act(async () => {
      release?.();
      await settle(100);
    });
    await waitFor(() => reads >= 3);
    await waitFor(() => experimentsAction() !== null && !experimentsAction()!.disabled);

    await settle(100);
    window.removeEventListener("unhandledrejection", onUnhandled);
    expect(unhandled).toEqual([]);
  }, 90_000);
});
