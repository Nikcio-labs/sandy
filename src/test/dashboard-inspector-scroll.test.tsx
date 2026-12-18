/** Selecting another sandbox in the shared desktop inspector must scroll its reused pane back to the top, while polling refreshes and actions on the same sandbox must leave the reader's scroll position alone. */

import { afterEach, beforeAll, describe, expect, it } from "vite-plus/test";
import { act } from "react";
import { page } from "vite-plus/test/browser";
import App from "../App";
import type { SandboxInfoDto } from "../domain/ipc/sandbox";
import { sandboxRows } from "./fixtures";
import { installTauri, mountApp, type Mounted } from "./mount";
import { waitFor } from "./wait";
import type { TauriMock } from "./tauri-mock";

let mounted: Mounted | null = null;

beforeAll(async () => {
  await page.viewport(1280, 480);
});

afterEach(() => {
  mounted?.unmount();
  mounted = null;
});

const inspector = () => {
  const element = document.querySelector<HTMLElement>(".inspector");
  expect(element, "no sandbox inspector").not.toBeNull();
  return element!;
};

const mountReady = async (configure?: (mock: TauriMock) => void) => {
  const mock = installTauri();
  mock.handle("get_preferences", () => ({ clipboard_tip_dismissed: true }));
  configure?.(mock);
  mounted = mountApp(<App />, mock);
  await waitFor(() => document.querySelector(".inshead h2")?.textContent === "web");
  return mock;
};

const selectSandbox = async (name: string) => {
  const row = [...document.querySelectorAll<HTMLButtonElement>(".rows .rowselect")].find(
    (candidate) => candidate.querySelector(".rowname")?.textContent === name,
  );
  expect(row, `no sandbox row named ${name}`).toBeDefined();
  await act(async () => {
    row!.click();
  });
  await waitFor(() => document.querySelector(".inshead h2")?.textContent === name);
};

const scrollInspector = async (top: number) => {
  await act(async () => {
    inspector().scrollTop = top;
  });
  expect(inspector().scrollTop).toBe(top);
};

describe("sandbox inspector scroll position", () => {
  it("resets to the top when selecting another sandbox", async () => {
    await mountReady();
    expect(inspector().scrollHeight).toBeGreaterThan(inspector().clientHeight);
    await scrollInspector(150);
    expect(inspector().scrollTop).toBeGreaterThan(0);

    await selectSandbox("experiments");

    expect(inspector().scrollTop).toBe(0);
    const heading = document.querySelector<HTMLElement>(".inshead h2")!;
    const paneTop = inspector().getBoundingClientRect().top;
    expect(heading.getBoundingClientRect().top).toBeGreaterThanOrEqual(paneTop);
  });

  it("keeps the scroll position on a same-sandbox refresh and action", async () => {
    let reads = 0;
    let stopped = false;
    await mountReady((mock) => {
      mock.handle("sandboxes", () => {
        reads += 1;
        return sandboxRows.map((row) => ({
          ...row,
          state: row.name === "web" && stopped ? "stopped" : row.state,
          workspaces: [...row.workspaces],
        }));
      });
      mock.handle("stop_sandbox", () => {
        stopped = true;
        return "Stopped";
      });
    });
    await waitFor(() => reads >= 1);
    await scrollInspector(120);

    await act(async () => {
      window.dispatchEvent(new Event("focus"));
    });
    await waitFor(() => reads >= 2);
    expect(inspector().scrollTop).toBe(120);

    const stop = [...inspector().querySelectorAll<HTMLButtonElement>("button")].find(
      (button) => button.textContent?.trim() === "Stop",
    );
    expect(stop, "no Stop button in web's inspector").toBeDefined();
    await act(async () => {
      stop!.click();
    });
    await waitFor(() => document.body.innerText.includes("Stopped web."));
    await waitFor(() => reads >= 3);
    await waitFor(
      () => document.querySelector(".inspector .inshead .state")?.textContent?.trim() === "Stopped",
    );
    expect(inspector().scrollTop).toBe(120);
  });

  it("keeps compact details focusing the back control and scrolling it into view", async () => {
    const tallRows: SandboxInfoDto[] = [
      ...sandboxRows,
      ...Array.from({ length: 6 }, (_, index) => ({
        name: `extra-${index}`,
        state: "stopped",
        agent: "shell",
        workspaces: [],
      })),
    ];
    await act(async () => {
      await page.viewport(600, 480);
    });
    const mock = installTauri();
    mock.handle("get_preferences", () => ({ clipboard_tip_dismissed: true }));
    mock.handle("sandboxes", () => tallRows);
    mounted = mountApp(<App />, mock);
    await waitFor(() => document.querySelectorAll(".rows .rowselect").length === tallRows.length);

    const main = document.querySelector<HTMLElement>(".main")!;
    await act(async () => {
      main.scrollTop = main.scrollHeight;
    });
    expect(main.scrollTop).toBeGreaterThan(0);

    await selectSandbox("experiments");

    const back = document.querySelector<HTMLButtonElement>(".inspector-back");
    expect(back, "no compact back control").not.toBeNull();
    expect(document.activeElement).toBe(back);
    expect(getComputedStyle(inspector()).position).toBe("static");
    const mainTop = main.getBoundingClientRect().top;
    expect(back!.getBoundingClientRect().top).toBeGreaterThanOrEqual(mainTop);
    expect(back!.getBoundingClientRect().top).toBeLessThan(mainTop + 100);
  });
});
