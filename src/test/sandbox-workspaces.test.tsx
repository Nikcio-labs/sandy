/**
 * The sandbox inspector lists every host workspace the CLI reports for one
 * sandbox. Multiple paths stay separate lines and pluralise the label, while a
 * mountless sandbox keeps the singular label and its explanation.
 */

import { afterEach, beforeAll, describe, expect, it } from "vite-plus/test";
import { act } from "react";
import { page } from "vite-plus/test/browser";
import App from "../App";
import type { SandboxInfoDto } from "../domain/ipc/sandbox";
import { desktopViewport, installTauri, mountApp, type Mounted } from "./mount";
import { settle, waitFor } from "./wait";

let mounted: Mounted | null = null;

beforeAll(() => {
  void desktopViewport();
});

afterEach(() => {
  mounted?.unmount();
  mounted = null;
});

const rows: SandboxInfoDto[] = [
  {
    name: "web",
    state: "running",
    agent: "claude",
    workspaces: ["/home/user/first, with comma", "/home/user/second"],
  },
  {
    name: "solo",
    state: "stopped",
    agent: "shell",
    workspaces: ["/home/user/solo"],
  },
  {
    name: "scratch",
    state: "stopped",
    agent: "opencode",
    workspaces: [],
  },
];

const mountWorkspaceRows = async (sandboxes: SandboxInfoDto[]) => {
  const mock = installTauri();
  mock.handle("sandboxes", () => sandboxes);
  mounted = mountApp(<App />, mock);
  await waitFor(() => document.querySelector(".inspector-details") !== null, 10_000);
};

const terms = () =>
  [...document.querySelectorAll(".inspector-details dt")].map((element) => element.textContent);

const termValue = (label: string) => {
  const term = [...document.querySelectorAll<HTMLElement>(".inspector-details dt")].find(
    (element) => element.textContent === label,
  );
  return term?.nextElementSibling?.textContent ?? "";
};

const workspacePaths = () =>
  [...document.querySelectorAll(".inspector-workspaces li")].map(
    (element) => element.textContent ?? "",
  );

const selectSandbox = async (name: string) => {
  const row = [...document.querySelectorAll<HTMLButtonElement>(".rows .rowselect")].find(
    (candidate) => candidate.querySelector(".rowname")?.textContent === name,
  );
  expect(row, `no sandbox row named ${name}`).toBeDefined();
  await act(async () => {
    row!.click();
  });
  await waitFor(() => document.querySelector(".inspector h2")?.textContent === name);
};

describe("sandbox inspector workspaces", () => {
  it("shows one workspace path per line and pluralises the label", async () => {
    await mountWorkspaceRows(rows);

    await waitFor(() => terms().includes("Workspaces"));
    expect(workspacePaths()).toEqual(["/home/user/first, with comma", "/home/user/second"]);
    expect(
      document.querySelector(".inspector .boundary-note strong")?.textContent,
    ).toBe("These folders are shared with your host");
  });

  it("keeps the singular label for one workspace and for a mountless sandbox", async () => {
    await mountWorkspaceRows(rows);

    await selectSandbox("solo");
    expect(terms()).toContain("Workspace");
    expect(terms()).not.toContain("Workspaces");
    expect(workspacePaths()).toEqual(["/home/user/solo"]);

    await selectSandbox("scratch");

    expect(terms()).toContain("Workspace");
    expect(terms()).not.toContain("Workspaces");
    expect(workspacePaths()).toEqual([]);
    expect(termValue("Workspace")).toBe("None (mountless)");
    expect(document.querySelector(".inspector .boundary-note strong")?.textContent).toBe(
      "Files stay in this sandbox",
    );
  });
});

/**
 * The CLI accepts far longer names than the inspector can show beside the state
 * pill. Truncation must stay in CSS so screen readers still announce the whole
 * name, and the hover tooltip is the sighted reader's fallback.
 */
describe("long sandbox names", () => {
  const longName = "customer-support-evaluation-sandbox-with-a-very-long-descriptive-name";
  const longRows: SandboxInfoDto[] = [
    { name: longName, state: "running", agent: "claude", workspaces: ["/home/user/projects/web"] },
  ];

  const heading = () => {
    const element = document.querySelector<HTMLElement>(".inshead h2");
    expect(element, "no inspector heading").not.toBeNull();
    return element!;
  };

  const expectOneLine = () => {
    const element = heading();
    const style = getComputedStyle(element);
    expect(style.whiteSpace).toBe("nowrap");
    expect(style.textOverflow).toBe("ellipsis");
    const lineHeight = parseFloat(style.lineHeight);
    // The header keeps its single title line, so actions and MCP servers stay
    // where a short name puts them.
    const head = document.querySelector<HTMLElement>(".inshead")!;
    expect(head.getBoundingClientRect().height).toBeLessThan(lineHeight * 2);
    // The text overflows its box: it is clipped visually, never sliced in the DOM.
    expect(element.scrollWidth).toBeGreaterThan(element.clientWidth);
  };

  const row = () =>
    [...document.querySelectorAll<HTMLButtonElement>(".rows .rowselect")].find(
      (candidate) => candidate.querySelector(".rowname")?.textContent === longName,
    );

  it("keeps the whole name as the heading's accessible name and text", async () => {
    await mountWorkspaceRows(longRows);
    await waitFor(() => heading().textContent === longName);

    await act(async () => {
      await page.viewport(1200, 800);
      await settle();
    });

    const element = heading();
    // The locator resolves by accessible name, so a JS substring "fix" would
    // break this line even though the pixels still looked right.
    expect(page.getByRole("heading", { level: 2, name: longName }).element()).toBe(element);
    expect(element.textContent).toBe(longName);
    expect(element.title).toBe(longName);
    expectOneLine();

    expect(row()?.title).toBe(longName);
  }, 30_000);

  it("stays on one line in the compact inspector at 600x480", async () => {
    await act(async () => {
      await page.viewport(600, 480);
      await settle();
    });

    // Compact mode has no auto-preview, so mount first and select the row:
    // clicking the previewed row on a wide window would close the inspector.
    const mock = installTauri();
    mock.handle("sandboxes", () => longRows);
    mounted = mountApp(<App />, mock);
    await waitFor(() => document.querySelector(".rows .rowselect") !== null);
    const selectableRow = row()!;
    expect(selectableRow, "no long-name row").toBeDefined();
    await act(async () => {
      selectableRow.click();
    });
    await waitFor(() => document.querySelector(".inshead h2")?.textContent === longName);

    expect(heading().textContent).toBe(longName);
    expect(heading().title).toBe(longName);
    expectOneLine();

    await act(async () => {
      await desktopViewport();
      await settle();
    });
  }, 30_000);
});
