/** Keyboard focus must survive dashboard lifecycle, refresh, and dialog operations: pressed controls stay focusable via aria-disabled, and focus moves to a sensible replacement instead of falling to <body>. */

import { afterEach, beforeAll, describe, expect, it } from "vite-plus/test";
import { act } from "react";
import { page } from "vite-plus/test/browser";
import App from "../App";
import type { SandboxInfoDto } from "../domain/ipc/sandbox";
import { sandboxRows } from "./fixtures";
import { desktopViewport, installTauri, mountApp, type Mounted } from "./mount";
import { waitFor } from "./wait";
import type { TauriMock } from "./tauri-mock";

let mounted: Mounted | null = null;

beforeAll(() => {
  void desktopViewport();
});

afterEach(() => {
  localStorage.removeItem("sandy.openMethod");
  mounted?.unmount();
  mounted = null;
});

const rowList = (): SandboxInfoDto[] =>
  sandboxRows.map((row) => ({ ...row, workspaces: [...row.workspaces] }));

const accessibleName = (candidate: Element) =>
  (candidate.getAttribute("aria-label") ?? candidate.textContent ?? "").replace(/\s+/g, " ").trim();

const button = (label: string, root: ParentNode = document): HTMLButtonElement | undefined =>
  [...root.querySelectorAll<HTMLButtonElement>("button")].find(
    (candidate) => accessibleName(candidate) === label,
  );

const rowElement = (name: string): HTMLElement | undefined =>
  [...document.querySelectorAll<HTMLElement>(".rows .row")].find(
    (candidate) => candidate.querySelector(".rowname")?.textContent === name,
  );

const rowSelect = (name: string) =>
  rowElement(name)?.querySelector<HTMLButtonElement>(".rowselect");
const rowAction = (name: string) =>
  rowElement(name)?.querySelector<HTMLButtonElement>(".rowaction button");
const filterButton = (label: string) =>
  [...document.querySelectorAll<HTMLButtonElement>(".state-filters button")].find((candidate) =>
    candidate.textContent?.startsWith(label),
  );
const searchInput = () => document.querySelector<HTMLInputElement>(".listhead input");
const dialog = () => document.querySelector<HTMLDialogElement>("dialog[open]");

const press = async (element: HTMLButtonElement | null | undefined, label: string) => {
  expect(element, `no control labelled ${label}`).toBeDefined();
  await act(async () => {
    element!.focus();
    element!.click();
  });
};

const pressKey = async (key: string) => {
  await act(async () => {
    (document.activeElement as HTMLElement).dispatchEvent(
      new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }),
    );
  });
};

const escape = () => pressKey("Escape");

const setupReady = (): { mock: TauriMock; rows: SandboxInfoDto[] } => {
  const rows = rowList();
  const mock = installTauri();
  mock.handle("sandboxes", () => rows.map((row) => ({ ...row, workspaces: [...row.workspaces] })));
  return { mock, rows };
};

/** A sandboxes handler that can hold selected reads open without leaking a pending shared list promise between tests. */
const holdableReads = (rows: SandboxInfoDto[]) => {
  let holdNext = false;
  let holdAll = false;
  let reads = 0;
  const releases: Array<() => void> = [];
  const snapshot = () => rows.map((row) => ({ ...row, workspaces: [...row.workspaces] }));
  return {
    handler: () => {
      reads += 1;
      if (!holdNext && !holdAll) return snapshot();
      holdNext = false;
      return new Promise<SandboxInfoDto[]>((resolve) => {
        releases.push(() => resolve(snapshot()));
      });
    },
    holdNext: () => {
      holdNext = true;
    },
    holdAll: () => {
      holdAll = true;
    },
    count: () => reads,
    held: () => releases.length,
    releaseAll: async () => {
      await act(async () => {
        while (releases.length) releases.shift()!();
        await new Promise((resolve) => setTimeout(resolve, 30));
      });
    },
  };
};

describe("dashboard action focus", () => {
  it("keeps focus in compact details after Stop and keeps Escape returning to the list", async () => {
    await page.viewport(600, 480);
    const { mock, rows } = setupReady();
    const reads = holdableReads(rows);
    mock.handle("sandboxes", reads.handler);
    let stopCalls = 0;
    let resolveStop: (() => void) | null = null;
    mock.handle("stop_sandbox", () => {
      stopCalls += 1;
      return new Promise<string>((resolve) => {
        resolveStop = () => {
          rows.find((row) => row.name === "web")!.state = "stopped";
          reads.holdNext();
          resolve("Stopped");
        };
      });
    });
    mounted = mountApp(<App />, mock);
    await waitFor(() => rowSelect("web") !== undefined);

    await press(rowSelect("web"), "web row");
    await waitFor(() => document.querySelector(".inspector-back") === document.activeElement);
    const stop = button("Stop", document.querySelector(".inspector")!);
    await press(stop, "Stop");

    expect(document.activeElement).toBe(stop);
    expect(stop?.getAttribute("aria-disabled")).toBe("true");
    expect(accessibleName(stop!)).toBe("Stopping…");
    stop!.click();
    expect(stopCalls, "a guarded second click does not repeat the action").toBe(1);

    await act(async () => {
      resolveStop?.();
      await new Promise((resolve) => setTimeout(resolve, 30));
    });
    await waitFor(() => document.body.textContent?.includes("Stopped web.") ?? false);
    await waitFor(() => reads.held() === 1);
    // The follow-up read can land after the action settles; the still-running controls keep focus until the replacement exists.
    expect(document.activeElement).toBe(stop);
    expect(stop?.getAttribute("aria-disabled")).toBeNull();
    expect(button("Start sandbox", document.querySelector(".inspector")!)).toBeUndefined();

    await reads.releaseAll();
    const start = button("Start sandbox", document.querySelector(".inspector")!);
    await waitFor(() => document.activeElement === start);
    expect(accessibleName(document.activeElement as Element)).toBe("Start sandbox");
    expect(document.activeElement).not.toBe(
      button("Remove", document.querySelector(".inspector")!),
    );

    await escape();
    await waitFor(() => document.querySelector(".inspector") === null);
    await waitFor(() => document.activeElement === rowSelect("web"));
    expect(document.querySelector<HTMLElement>(".board > div")?.hidden).toBe(false);
  }, 90_000);

  it("keeps focus on Restart while it runs and after a delayed list read settles", async () => {
    await desktopViewport();
    const { mock, rows } = setupReady();
    const reads = holdableReads(rows);
    mock.handle("sandboxes", reads.handler);
    let restartCalls = 0;
    let resolveRestart: (() => void) | null = null;
    mock.handle("restart_sandbox", () => {
      restartCalls += 1;
      return new Promise<string>((resolve) => {
        resolveRestart = () => {
          reads.holdNext();
          resolve("Restarted");
        };
      });
    });
    mounted = mountApp(<App />, mock);
    await waitFor(() => rowSelect("web") !== undefined);
    const restart = button("Restart", document.querySelector(".inspector")!);
    await press(restart, "Restart");

    expect(document.activeElement).toBe(restart);
    expect(restart?.getAttribute("aria-disabled")).toBe("true");
    expect(accessibleName(restart!)).toBe("Restarting…");
    restart!.click();
    expect(restartCalls, "a guarded second click does not repeat the action").toBe(1);

    await act(async () => {
      resolveRestart?.();
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
    await waitFor(() => document.body.textContent?.includes("Restarted web.") ?? false);
    await waitFor(() => reads.held() === 1);
    expect(document.activeElement, "focus stays on Restart while the follow-up read hangs").toBe(
      restart,
    );
    expect(restart?.getAttribute("aria-disabled")).toBeNull();

    await reads.releaseAll();
    expect(document.activeElement, "focus stays on Restart after the list updates").toBe(restart);
  }, 90_000);

  it("keeps focus on a list row action while it runs and when the row stays visible", async () => {
    await desktopViewport();
    const { mock, rows } = setupReady();
    let resolveStart: (() => void) | null = null;
    let startCalls = 0;
    mock.handle("start_sandbox", () => {
      startCalls += 1;
      return new Promise<string>((resolve) => {
        resolveStart = () => {
          rows.find((row) => row.name === "experiments")!.state = "running";
          resolve("Started");
        };
      });
    });
    mounted = mountApp(<App />, mock);
    await waitFor(() => rowAction("experiments") !== undefined);
    const start = rowAction("experiments");
    await press(start, "Start experiments");
    expect(document.activeElement).toBe(start);
    expect(start?.getAttribute("aria-disabled")).toBe("true");
    start!.click();
    expect(startCalls).toBe(1);

    await act(async () => {
      resolveStart?.();
      await new Promise((resolve) => setTimeout(resolve, 30));
    });
    await waitFor(() => document.body.textContent?.includes("Started experiments.") ?? false);
    await waitFor(() => accessibleName(rowAction("experiments")!) === "Open experiments");
    expect(document.activeElement).toBe(rowAction("experiments"));
    expect(rowAction("experiments")?.getAttribute("aria-disabled")).toBeNull();
  }, 90_000);

  it("moves focus to the next row or search when a row action leaves the filtered list", async () => {
    await desktopViewport();
    const { mock, rows } = setupReady();
    rows.push({
      name: "notes",
      state: "stopped",
      agent: "opencode",
      workspaces: [],
    });
    const starters = new Map<string, () => void>();
    mock.handle("start_sandbox", (args) => {
      const name = String(args.name);
      return new Promise<string>((resolve) => {
        starters.set(name, () => {
          rows.find((row) => row.name === name)!.state = "running";
          resolve("Started");
        });
      });
    });
    mounted = mountApp(<App />, mock);
    await waitFor(() => rowSelect("notes") !== undefined);
    await press(filterButton("Stopped"), "Stopped filter");
    await waitFor(() => rowSelect("experiments") !== undefined && rowSelect("notes") !== undefined);

    await press(rowAction("experiments"), "Start experiments");
    expect(document.activeElement).toBe(rowAction("experiments"));
    await act(async () => {
      starters.get("experiments")?.();
      await new Promise((resolve) => setTimeout(resolve, 30));
    });
    await waitFor(() => rowSelect("experiments") === undefined);
    await waitFor(() => document.activeElement === rowSelect("notes"));

    await press(rowAction("notes"), "Start notes");
    await act(async () => {
      starters.get("notes")?.();
      await new Promise((resolve) => setTimeout(resolve, 30));
    });
    await waitFor(() => rowSelect("notes") === undefined);
    await waitFor(() => document.activeElement === searchInput());
  }, 90_000);

  it("keeps focus on Refresh sandboxes while refreshing and polling", async () => {
    await desktopViewport();
    const { mock, rows } = setupReady();
    const reads = holdableReads(rows);
    mock.handle("sandboxes", reads.handler);
    mounted = mountApp(<App />, mock);
    await waitFor(() => rowSelect("web") !== undefined);
    const refresh = document.querySelector<HTMLButtonElement>(
      'button[aria-label="Refresh sandboxes"]',
    );
    reads.holdAll();
    await press(refresh, "Refresh sandboxes");
    expect(document.activeElement).toBe(refresh);
    expect(refresh?.getAttribute("aria-disabled")).toBe("true");
    await waitFor(() => reads.held() === 1);
    const readsAfterClick = reads.count();
    refresh!.click();
    expect(reads.count(), "a guarded refresh click while busy is ignored").toBe(readsAfterClick);

    await reads.releaseAll();
    await waitFor(() => refresh?.getAttribute("aria-disabled") === null);
    expect(document.activeElement).toBe(refresh);

    // The background poll shares this control and must not pull focus off it either.
    await act(async () => {
      window.dispatchEvent(new Event("focus"));
    });
    await waitFor(() => reads.held() === 1);
    expect(document.activeElement).toBe(refresh);
    expect(refresh?.getAttribute("aria-disabled")).toBe("true");
    await reads.releaseAll();
    await waitFor(() => refresh?.getAttribute("aria-disabled") === null);
    expect(document.activeElement).toBe(refresh);
  }, 90_000);

  it("keeps focus on status-strip retry while retrying and returns it to the list on recovery", async () => {
    await desktopViewport();
    const { mock, rows } = setupReady();
    let fail = false;
    mock.handle("sandboxes", () => {
      if (fail) throw new Error("The daemon went away.");
      return rows.map((row) => ({ ...row, workspaces: [...row.workspaces] }));
    });
    mounted = mountApp(<App />, mock);
    await waitFor(() => rowSelect("web") !== undefined);
    fail = true;
    await act(async () => {
      window.dispatchEvent(new Event("focus"));
    });
    await waitFor(() => document.querySelector(".status-strip") !== null);

    fail = false;
    const reads = holdableReads(rows);
    reads.holdAll();
    mock.handle("sandboxes", reads.handler);
    const retry = button("Try again", document.querySelector(".status-strip")!);
    await press(retry, "Try again");
    expect(document.activeElement).toBe(retry);
    expect(retry?.getAttribute("aria-disabled")).toBe("true");
    expect(accessibleName(retry!)).toBe("Retrying…");
    await waitFor(() => reads.held() === 1);
    const readsAfterClick = reads.count();
    retry!.click();
    expect(reads.count()).toBe(readsAfterClick);

    await reads.releaseAll();
    await waitFor(() => document.querySelector(".status-strip") === null);
    await waitFor(() => document.activeElement === searchInput());
  }, 90_000);

  it("launches Terminal directly, remembers the method, and keeps focus through failure and retry", async () => {
    await desktopViewport();
    const { mock } = setupReady();
    let launchCalls = 0;
    let resolveLaunch: (() => void) | null = null;
    let rejectLaunch: ((failure: Error) => void) | null = null;
    mock.handle("open_terminal", () => {
      launchCalls += 1;
      return new Promise<void>((resolve, reject) => {
        resolveLaunch = resolve;
        rejectLaunch = reject;
      });
    });
    mounted = mountApp(<App />, mock);
    await waitFor(() => rowAction("web") !== undefined);
    expect(button("Sandy Desktop", document.querySelector(".inspector")!)).toBeDefined();
    const opener = button("Open options for web");
    await press(opener, "Open options for web");
    await press(button("Terminal", document.querySelector(".open-menu")!), "Terminal");
    expect(dialog()).toBeNull();
    expect(document.activeElement).toBe(opener);
    const terminal = rowAction("web");
    expect(terminal?.getAttribute("aria-disabled")).toBe("true");
    expect(accessibleName(terminal!)).toBe("Open web");
    terminal!.click();
    expect(launchCalls).toBe(1);

    await act(async () => {
      rejectLaunch?.(new Error("no terminal emulator"));
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
    await waitFor(
      () => document.body.textContent?.includes("Couldn’t open a terminal for web") ?? false,
    );
    expect(document.activeElement).toBe(opener);
    expect(terminal?.getAttribute("aria-disabled")).toBeNull();
    await press(terminal, "Open web");
    expect(launchCalls).toBe(2);
    await act(async () => {
      resolveLaunch?.();
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
    await waitFor(() => document.body.textContent?.includes("Opened a terminal for web.") ?? false);
    expect(document.activeElement).toBe(terminal);
    expect(dialog()).toBeNull();
  }, 90_000);

  it("navigates the open options menu by keyboard and restores focus on Escape", async () => {
    await desktopViewport();
    const { mock } = setupReady();
    mounted = mountApp(<App />, mock);
    await waitFor(() => rowAction("web") !== undefined);
    const trigger = button("Open options for web")!;
    await press(trigger, "Open options for web");
    const menu = document.querySelector<HTMLElement>(".open-menu")!;
    expect(menu).not.toBeNull();
    await waitFor(() => accessibleName(document.activeElement as Element) === "Sandy Desktop");
    await pressKey("ArrowDown");
    await waitFor(() => accessibleName(document.activeElement as Element) === "VS Code");
    await pressKey("End");
    await waitFor(() => accessibleName(document.activeElement as Element) === "OpenCode Desktop");
    await pressKey("Home");
    await waitFor(() => accessibleName(document.activeElement as Element) === "Sandy Desktop");
    await pressKey("ArrowUp");
    await waitFor(() => accessibleName(document.activeElement as Element) === "OpenCode Desktop");
    await escape();
    await waitFor(() => document.querySelector(".open-menu") === null);
    expect(document.activeElement).toBe(trigger);
  }, 90_000);

  it("launches VS Code directly, persists the selected method, and unlocks for retry on failure", async () => {
    await desktopViewport();
    const { mock } = setupReady();
    let calls = 0;
    let fail = true;
    mock.handle("open_vscode", () => {
      calls += 1;
      if (fail) throw new Error("code launcher missing");
    });
    mounted = mountApp(<App />, mock);
    await waitFor(() => rowAction("web") !== undefined);
    const opener = button("Open options for web");
    await press(opener, "Open options for web");
    await press(button("VS Code", document.querySelector(".open-menu")!), "VS Code");
    expect(dialog()).toBeNull();
    expect(calls).toBe(1);
    expect(localStorage.getItem("sandy.openMethod")).toBe("vscode");
    expect(button("VS Code", document.querySelector(".inspector")!)).toBeDefined();
    await waitFor(
      () =>
        document.body.textContent?.includes("Couldn’t open VS Code for web: code launcher missing") ??
        false,
    );
    expect(rowAction("web")?.getAttribute("aria-disabled")).toBeNull();

    fail = false;
    await press(rowAction("web"), "Open web");
    expect(calls).toBe(2);
    await waitFor(
      () => document.body.textContent?.includes("Requested VS Code for web.") ?? false,
    );
    expect(dialog()).toBeNull();
  }, 90_000);

  it("keeps connection-info retry focus inside the Connect dialog", async () => {
    await desktopViewport();
    const { mock } = setupReady();
    let fail = true;
    let releaseInfo: (() => void) | null = null;
    mock.handle("connection_info", () => {
      if (fail) throw new Error("ssh config unavailable");
      return new Promise<{ host: string; user: string; command: string }>((resolve) => {
        releaseInfo = () =>
          resolve({ host: "web.sbx", user: "_default_user_", command: "ssh web.sbx" });
      });
    });
    mounted = mountApp(<App />, mock);
    await waitFor(() => rowAction("web") !== undefined);
    await press(button("Open options for web"), "Open options for web");
    await press(
      button("OpenCode Desktop", document.querySelector(".open-menu")!),
      "OpenCode Desktop",
    );
    await waitFor(
      () => dialog()?.textContent?.includes("Couldn’t read SSH connection information.") ?? false,
    );
    fail = false;
    const retry = button("Try again", dialog()!);
    await press(retry, "Try again");
    await waitFor(() => releaseInfo !== null);
    expect(document.activeElement, "retry keeps focus inside the dialog while loading").not.toBe(
      document.body,
    );
    expect(dialog()?.contains(document.activeElement)).toBe(true);

    await act(async () => {
      releaseInfo?.();
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
    await waitFor(() => dialog()?.textContent?.includes("ssh web.sbx") ?? false);
    expect(dialog()?.contains(document.activeElement)).toBe(true);
    expect(document.activeElement).not.toBe(document.body);
  }, 90_000);
});
