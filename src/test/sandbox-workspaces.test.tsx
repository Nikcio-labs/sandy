/**
 * The sandbox inspector lists every host workspace the CLI reports for one
 * sandbox. Multiple paths stay separate lines and pluralise the label, while a
 * mountless sandbox keeps the singular label and its explanation.
 */

import { afterEach, beforeAll, describe, expect, it } from "vite-plus/test";
import { act } from "react";
import App from "../App";
import type { SandboxInfoDto } from "../domain/ipc/sandbox";
import { desktopViewport, installTauri, mountApp, type Mounted } from "./mount";
import { waitFor } from "./wait";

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
