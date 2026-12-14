/**
 * Dashboard geometry guards: the first paint must already reserve the final
 * horizontal layout and the status slot, so the arrival of rows, an empty list,
 * a failed first load, or a failed background poll moves nothing. Such a shift
 * is invisible to a screenshot but moves the heading, the call to action, and
 * every row while the user is aiming at them.
 */

import { afterAll, beforeAll, afterEach, describe, expect, it } from "vite-plus/test";
import { act } from "react";
import { page } from "vite-plus/test/browser";
import App from "../App";
import { sandboxRows, setupCompleteResponse } from "./fixtures";
import { installTauri, mountApp, type Mounted } from "./mount";
import { waitFor } from "./wait";
import type { TauriMock } from "./tauri-mock";

let tauri: TauriMock;
let mounted: Mounted | null = null;

beforeAll(() => {
  tauri = installTauri();
});

afterEach(() => {
  mounted?.unmount();
  mounted = null;
  tauri.handle("check_setup", () => setupCompleteResponse);
  tauri.handle("get_preferences", () => ({ clipboard_tip_dismissed: true }));
  tauri.handle("sandboxes", () => sandboxRows);
});

afterAll(() => {
  mounted?.unmount();
});

const rect = (element: Element) => {
  const box = element.getBoundingClientRect();
  return { top: box.top, left: box.left, width: box.width, height: box.height };
};

const requireElement = <T extends Element>(selector: string): T => {
  const element = document.querySelector<T>(selector);
  expect(element, `missing ${selector}`).not.toBeNull();
  return element as T;
};

const geometry = () => {
  const board = requireElement<HTMLElement>(".board");
  const row = document.querySelector(".row");
  return {
    pagehead: rect(requireElement(".pagehead")).height,
    board: rect(board),
    columns: getComputedStyle(board).gridTemplateColumns,
    panel: rect(requireElement('[aria-label="Local sandboxes"]')),
    slot: rect(requireElement(".status-slot")).height,
    row: row ? row.getBoundingClientRect().top : null,
  };
};

const expectStable = (
  before: ReturnType<typeof geometry>,
  after: ReturnType<typeof geometry>,
  label: string,
) => {
  expect(Math.abs(after.pagehead - before.pagehead), `${label}: pagehead height`).toBeLessThanOrEqual(
    1,
  );
  expect(Math.abs(after.board.top - before.board.top), `${label}: board top`).toBeLessThanOrEqual(1);
  expect(Math.abs(after.board.width - before.board.width), `${label}: board width`).toBeLessThanOrEqual(
    1,
  );
  expect(after.columns, `${label}: board columns`).toBe(before.columns);
  expect(Math.abs(after.panel.width - before.panel.width), `${label}: list width`).toBeLessThanOrEqual(
    1,
  );
  expect(Math.abs(after.slot - before.slot), `${label}: status slot height`).toBeLessThanOrEqual(1);
  if (before.row !== null && after.row !== null) {
    expect(Math.abs(after.row - before.row), `${label}: row top`).toBeLessThanOrEqual(1);
  }
};

type Deferred = {
  resolve: (rows: typeof sandboxRows) => void;
  reject: (failure: Error) => void;
};

/** Hold the list read open so the loading state can be measured. */
const deferSandboxes = (): Deferred => {
  const deferred = { resolve: () => {}, reject: () => {} } as unknown as Deferred;
  const pending = new Promise<typeof sandboxRows>((resolve, reject) => {
    deferred.resolve = resolve;
    deferred.reject = reject;
  });
  tauri.handle("sandboxes", () => pending);
  return deferred;
};

const flush = async () => {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 150));
  });
};

const splitTracks = (columns: string) => columns.split(" ").length;

for (const [width, height] of [
  [1280, 800],
  [1000, 700],
  [600, 480],
] as const) {
  describe(`dashboard geometry at ${width}x${height}`, () => {
    it("keeps the page head, board, and inspector column in place when rows arrive", async () => {
      await page.viewport(width, height);
      tauri.handle("check_setup", () => setupCompleteResponse);
      const deferred = deferSandboxes();
      mounted = mountApp(<App />, tauri);
      await waitFor(
        () =>
          document.querySelector(".board") !== null &&
          document.querySelector(".skeleton") !== null,
      );

      const loading = geometry();
      expect(splitTracks(loading.columns)).toBe(width >= 980 ? 2 : 1);

      deferred.resolve(sandboxRows);
      await flush();
      await waitFor(() => document.querySelectorAll(".row").length === 2);

      const loaded = geometry();
      expectStable(loading, loaded, `${width}x${height} ready`);
      expect(splitTracks(loaded.columns)).toBe(width >= 980 ? 2 : 1);
    }, 90_000);

    it("keeps the board in place when the first load fails", async () => {
      await page.viewport(width, height);
      tauri.handle("check_setup", () => setupCompleteResponse);
      const deferred = deferSandboxes();
      mounted = mountApp(<App />, tauri);
      await waitFor(
        () =>
          document.querySelector(".board") !== null &&
          document.querySelector(".skeleton") !== null,
      );

      const loading = geometry();
      deferred.reject(new Error("The daemon went away."));
      await flush();
      await waitFor(() => document.querySelector(".status-strip") !== null);

      const failed = geometry();
      expectStable(loading, failed, `${width}x${height} first load error`);
      const strip = requireElement<HTMLElement>(".status-strip");
      expect(strip.getAttribute("role")).toBe("status");
      expect(strip.textContent).toContain("Couldn’t load your sandboxes.");
      expect(strip.textContent).toContain("The daemon went away.");
      expect(document.querySelector(".row")).toBeNull();
    }, 90_000);
  });
}

describe("dashboard refresh failure", () => {
  for (const [width, height] of [
    [1280, 800],
    [600, 480],
  ] as const) {
    it(`reports a failed poll at ${width}x${height} without moving the rows`, async () => {
      await page.viewport(width, height);
      tauri.handle("check_setup", () => setupCompleteResponse);
      tauri.handle("get_preferences", () => ({ clipboard_tip_dismissed: true }));
      tauri.handle("sandboxes", () => sandboxRows);
      mounted = mountApp(<App />, tauri);
      await waitFor(() => document.querySelectorAll(".row").length === 2);

      const before = geometry();
      expect(document.querySelector(".status-strip")).toBeNull();

      // A poll failure arrives with no user input; focus is the same refresh path.
      tauri.handle("sandboxes", () => {
        throw new Error("The daemon went away.");
      });
      await act(async () => {
        window.dispatchEvent(new Event("focus"));
      });
      await waitFor(() => document.querySelector(".status-strip") !== null);
      await flush();

      const stale = geometry();
      expectStable(before, stale, `${width}x${height} refresh failure`);
      expect(document.querySelectorAll(".row").length).toBe(2);

      const strip = requireElement<HTMLElement>(".status-strip");
      expect(strip.getAttribute("role")).toBe("status");
      expect(strip.textContent).toContain(
        "Couldn’t refresh your sandboxes. Showing the last known list.",
      );
      const detail = requireElement<HTMLElement>(".status-detail");
      expect(detail.textContent).toBe("The daemon went away.");
      expect(detail.title).toBe("The daemon went away.");
      const retry = [...strip.querySelectorAll<HTMLButtonElement>("button")].find((button) =>
        button.textContent?.includes("Try again"),
      );
      expect(retry, "no Try again in the strip").toBeDefined();
      expect(retry!.disabled).toBe(false);
      if (width === 600) {
        const rows = document.querySelectorAll(".row");
        expect(rows[1].getBoundingClientRect().bottom).toBeLessThanOrEqual(height);
      }

      // A second failed poll in the same outage keeps one notice in place.
      await act(async () => {
        window.dispatchEvent(new Event("focus"));
      });
      await flush();
      expect(document.querySelectorAll(".status-strip").length).toBe(1);
      expect(requireElement(".status-detail").textContent).toBe("The daemon went away.");
      expectStable(before, geometry(), `${width}x${height} repeated failure`);

      tauri.handle("sandboxes", () => sandboxRows);
      await act(async () => {
        retry!.click();
      });
      await waitFor(() => document.querySelector(".status-strip") === null);
      await flush();

      expectStable(before, geometry(), `${width}x${height} refresh recovery`);
      expect(document.querySelectorAll(".row").length).toBe(2);
    }, 90_000);
  }
});
