/** Removing a sandbox must announce success, drop the deleted row immediately, refresh from the CLI, and keep focus on a surviving control even when an older poll returns stale rows. Ordinary inspector closes keep the selected row focused. */

import { afterEach, beforeAll, describe, expect, it } from "vite-plus/test";
import { act } from "react";
import { page } from "vite-plus/test/browser";
import App from "../App";
import type { SandboxInfoDto } from "../domain/ipc/sandbox";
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

const rowButton = (name: string) =>
  [...document.querySelectorAll<HTMLButtonElement>(".rows .rowselect")].find(
    (button) => button.title === name,
  ) ?? null;

const toastText = () => document.querySelector(".toast")?.textContent ?? "";

const openRemoveDialog = async () => {
  const remove = [...document.querySelectorAll<HTMLButtonElement>(".inspector button")].find(
    (button) => button.textContent?.trim() === "Remove",
  );
  expect(remove, "the inspector offers Remove for a stopped sandbox").toBeDefined();
  await act(async () => {
    remove!.click();
  });
  await waitFor(() => document.querySelector("dialog[open]") !== null);
};

const confirmRemove = async (name: string) => {
  const confirm = [...document.querySelectorAll<HTMLButtonElement>("dialog[open] button")].find(
    (button) => button.textContent?.includes("Remove sandbox"),
  );
  expect(confirm, "the confirm dialog offers Remove sandbox").toBeDefined();
  await act(async () => {
    confirm!.click();
  });
  await waitFor(
    () =>
      document.querySelector("dialog[open]") === null &&
      toastText().includes(`Removed ${name}.`),
  );
};

const selectRow = async (name: string) => {
  await act(async () => {
    rowButton(name)!.click();
  });
  await waitFor(() => document.querySelector(".inspector h2")?.textContent === name);
};

const setupDashboard = (rows = sandboxRows) => {
  const mock = installTauri();
  let current = structuredClone(rows) as SandboxInfoDto[];
  mock.handle("sandboxes", () => structuredClone(current));
  mock.handle("remove_sandbox", ({ name }) => {
    current = current.filter((row) => row.name !== name);
    return "Removed";
  });
  mounted = mountApp(<App />, mock);
  return { mock, rows: () => current };
};

describe("dashboard removal", () => {
  it("announces success, hides the row immediately, refreshes, and focuses the previous row", async () => {
    await desktopViewport();
    const mock = installTauri();
    let current = structuredClone(sandboxRows);
    let reads = 0;
    mock.handle("sandboxes", () => {
      reads += 1;
      return structuredClone(current);
    });
    mock.handle("remove_sandbox", ({ name }) => {
      current = current.filter((row) => row.name !== name);
      return "Removed";
    });
    mounted = mountApp(<App />, mock);
    await waitFor(() => rowButton("experiments") !== null, 10_000);

    await selectRow("experiments");
    await openRemoveDialog();
    await confirmRemove("experiments");

    expect(rowButton("experiments")).toBeNull();
    expect(document.querySelector('[aria-label="Start experiments"]')).toBeNull();
    expect(document.querySelector(".inspector")).toBeNull();
    expect(toastText()).toContain("Removed experiments.");
    await waitFor(() => reads >= 2);
    await waitFor(() => document.activeElement === rowButton("web"));
    expect(rowButton("web")?.getAttribute("aria-pressed")).toBe("false");
  });

  it("does not resurrect the removed row when a poll started before removal returns stale data", async () => {
    await desktopViewport();
    const initial = structuredClone(sandboxRows);
    let current = structuredClone(initial);
    let reads = 0;
    let releaseStale = () => {};
    let releaseFresh = () => {};
    const mock = installTauri();
    mock.handle("sandboxes", () => {
      reads += 1;
      if (reads === 2) {
        return new Promise((resolve) => {
          releaseStale = () => resolve(structuredClone(initial));
        });
      }
      if (reads === 3) {
        return new Promise((resolve) => {
          releaseFresh = () => resolve(structuredClone(current));
        });
      }
      return structuredClone(current);
    });
    mock.handle("remove_sandbox", ({ name }) => {
      current = current.filter((row) => row.name !== name);
      return "Removed";
    });
    mounted = mountApp(<App />, mock);
    await waitFor(() => rowButton("experiments") !== null, 10_000);

    const refreshButton = document.querySelector<HTMLButtonElement>(
      'button[aria-label="Refresh sandboxes"]',
    );
    expect(refreshButton?.disabled).toBe(false);
    await act(async () => {
      refreshButton!.click();
    });
    await waitFor(() => reads === 2);

    await selectRow("experiments");
    await openRemoveDialog();
    await confirmRemove("experiments");
    expect(reads, "the follow-up read waits for the older poll").toBe(2);
    expect(rowButton("experiments")).toBeNull();

    await act(async () => {
      releaseStale();
      await settle(50);
    });
    await waitFor(() => reads === 3);
    expect(rowButton("experiments"), "the stale poll cannot restore the row").toBeNull();
    expect(toastText()).toContain("Removed experiments.");

    await act(async () => {
      releaseFresh();
      await settle(100);
    });
    await waitFor(
      () =>
        document.querySelector<HTMLButtonElement>('button[aria-label="Refresh sandboxes"]')
          ?.disabled === false,
    );
    expect(rowButton("experiments")).toBeNull();
    expect(rowButton("web")).not.toBeNull();
  });

  it("restores focus to a surviving row in compact layout", async () => {
    await page.viewport(600, 480);
    setupDashboard();
    await waitFor(() => rowButton("experiments") !== null, 10_000);

    await selectRow("experiments");
    await openRemoveDialog();
    await confirmRemove("experiments");

    expect(document.querySelector(".inspector")).toBeNull();
    expect(rowButton("web")).not.toBeNull();
    await waitFor(() => document.activeElement === rowButton("web"));
  });

  it("falls back to the search field when the removed sandbox was the last row", async () => {
    await page.viewport(600, 480);
    setupDashboard([sandboxRows[1]]);
    await waitFor(() => rowButton("experiments") !== null, 10_000);

    await selectRow("experiments");
    await openRemoveDialog();
    await confirmRemove("experiments");

    expect(rowButton("experiments")).toBeNull();
    expect(document.querySelector(".rows .row")).toBeNull();
    const search = document.querySelector<HTMLInputElement>(
      'input[aria-label="Search sandboxes"]',
    );
    expect(search).not.toBeNull();
    await waitFor(() => document.activeElement === search);
  });
});

describe("dashboard inspector close focus", () => {
  it("returns focus to the selected row from All sandboxes in compact layout", async () => {
    await page.viewport(600, 480);
    setupDashboard();
    await waitFor(() => rowButton("experiments") !== null, 10_000);

    await selectRow("experiments");
    const back = [...document.querySelectorAll<HTMLButtonElement>(".inspector button")].find(
      (button) => button.textContent?.includes("All sandboxes"),
    );
    expect(back, "the compact inspector offers All sandboxes").toBeDefined();
    await act(async () => {
      back!.click();
    });

    expect(document.querySelector(".inspector")).toBeNull();
    expect(rowButton("experiments")?.checkVisibility()).toBe(true);
    await waitFor(() => document.activeElement === rowButton("experiments"));
  });

  it("returns focus to the selected row from Close sandbox details in wide layout", async () => {
    await desktopViewport();
    setupDashboard();
    await waitFor(() => rowButton("experiments") !== null, 10_000);

    await selectRow("experiments");
    const close = document.querySelector<HTMLButtonElement>('button[aria-label="Close sandbox details"]');
    expect(close, "the wide inspector offers Close sandbox details").not.toBeNull();
    await act(async () => {
      close!.click();
    });

    expect(document.querySelector(".inspector")).toBeNull();
    expect(rowButton("experiments")?.checkVisibility()).toBe(true);
    await waitFor(() => document.activeElement === rowButton("experiments"));
  });
});
