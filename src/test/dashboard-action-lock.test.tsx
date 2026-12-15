/**
 * The post-action list read must not own the row: a wedged `sbx ls` otherwise
 * leaves the sandbox's controls disabled and its spinner turning long after the
 * action succeeded and its toast fired.
 */

import { afterEach, beforeAll, describe, expect, it, vi } from "vite-plus/test";
import { act } from "react";
import App from "../App";
import { sandboxRows } from "./fixtures";
import { desktopViewport, installTauri, mountApp, type Mounted } from "./mount";

let mounted: Mounted | null = null;

beforeAll(async () => {
  await desktopViewport();
});

afterEach(() => {
  mounted?.unmount();
  mounted = null;
  vi.useRealTimers();
});

const accessibleName = (candidate: Element) =>
  candidate.getAttribute("aria-label") ?? candidate.textContent ?? "";

/** Flush the promise chains a mount and a click start, without real time. */
const flush = async () => {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(0);
  });
};

const experimentsAction = () => {
  const row = [...document.querySelectorAll<HTMLElement>(".rows .row")].find((candidate) =>
    candidate.textContent?.includes("experiments"),
  );
  return row?.querySelector<HTMLButtonElement>(".rowaction button") ?? null;
};

const experimentsRow = () => experimentsAction()?.closest(".row") ?? null;

describe("dashboard action lock", () => {
  it("re-enables the row when the follow-up list read hangs", async () => {
    vi.useFakeTimers();
    const mock = installTauri();
    let reads = 0;
    mock.handle("sandboxes", () => {
      reads += 1;
      // The first read renders the list; every later read is a wedged CLI.
      return reads === 1 ? sandboxRows : new Promise(() => {});
    });
    mock.handle("start_sandbox", () => "Started");
    mounted = mountApp(<App />, mock);
    await flush();

    const start = [...document.querySelectorAll<HTMLButtonElement>(".rowaction button")].find(
      (candidate) => accessibleName(candidate).includes("Start experiments"),
    );
    expect(start, "the list rendered before the click").toBeDefined();
    await act(async () => {
      start!.click();
    });
    await flush();

    expect(document.body.innerText).toContain("Started experiments.");
    // The action settles independently of the list read it triggered.
    expect(experimentsAction()?.disabled).toBe(false);
    expect(experimentsRow()?.querySelector(".spinner")).toBeNull();

    // Six poll ticks and a simulated second later, the row is still usable even
    // though every read after the first one is wedged.
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1_000);
    });
    expect(experimentsAction()?.disabled).toBe(false);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(30_000);
    });
    expect(experimentsAction()?.disabled).toBe(false);
    expect(experimentsRow()?.querySelector(".spinner")).toBeNull();
  }, 90_000);
});
