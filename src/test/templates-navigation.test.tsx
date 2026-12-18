/** Templates pane returns preserve the scrolled list or open detail pane and restore focus to the originating control instead of dropping to <main>. */

import { afterEach, describe, expect, it } from "vite-plus/test";
import { act } from "react";
import App from "../App";
import type { SavedTemplateDto } from "../domain/ipc/templates";
import { desktopViewport, installTauri, mountApp, type Mounted } from "./mount";
import { settle, waitFor } from "./wait";

let mounted: Mounted | null = null;

afterEach(() => {
  mounted?.unmount();
  mounted = null;
});

const accessibleName = (candidate: Element) =>
  candidate.getAttribute("aria-label") ?? candidate.textContent ?? "";

const buttons = () =>
  [...document.querySelectorAll<HTMLButtonElement>("button")].filter(
    (candidate) => candidate.getClientRects().length > 0 && !candidate.closest("[hidden]"),
  );
const button = (label: string, exact = false) =>
  buttons().find((candidate) => {
    const name = accessibleName(candidate).trim();
    return exact ? name === label : name.includes(label);
  });

const click = async (element: HTMLElement | undefined, label: string) => {
  expect(element, `no control labelled ${label}`).toBeDefined();
  await act(async () => {
    element!.click();
    await settle(100);
  });
};

const templatesFixture = (count: number): SavedTemplateDto[] =>
  Array.from({ length: count }, (_, index) => {
    const number = index + 1;
    return {
      id: `tpl-${number}`,
      name: `Template ${String(number).padStart(2, "0")}`,
      path: `/home/user/.local/share/sandy/templates/t-${number}.yaml`,
      agent: "shell",
      workspace: index % 2 ? `/home/user/projects/p${number}` : "",
      kit_version: 3,
      credentials: [],
      content: `schemaVersion: "1"\nname: Template ${number}\nagent: shell\n`,
      mcp_servers: [],
    };
  });

const longDetailTemplate = (): SavedTemplateDto => {
  const additional = Array.from({ length: 30 }, (_, index) => ({
    path: `/home/user/projects/extra-${index + 1}`,
    target: `/workspace/extra-${index + 1}`,
  }));
  return {
    id: "tpl-detail",
    name: "Long detail",
    path: "/home/user/.local/share/sandy/templates/long-detail.yaml",
    agent: "shell",
    workspace: "/home/user/projects/detail",
    additional_workspaces: additional,
    kit_version: 3,
    credentials: [],
    content: [
      'schemaVersion: "1"',
      "name: Long detail",
      "agent: shell",
      "workspace: /home/user/projects/detail",
      "additionalWorkspaces:",
      ...additional.flatMap((mount) => [
        `  - path: ${mount.path}`,
        `    target: ${mount.target}`,
      ]),
      "",
    ].join("\n"),
    mcp_servers: [],
  };
};

const openTemplates = async (mock: ReturnType<typeof installTauri>, templates: SavedTemplateDto[]) => {
  mock.handle("list_templates", () => structuredClone(templates));
  mock.handle("template_warnings", () => []);
  mock.handle("sandboxes", () => []);
  mock.handle("launch_template", () => ({ resumed: false, summary: "Sandbox launched." }));
  mounted = mountApp(<App />, mock);
  await waitFor(() => button("Templates", true) !== undefined);
  await click(button("Templates", true), "Templates rail button");
  await waitFor(() => document.querySelector(".template-row") !== null);
  await settle(100);
};

describe("Templates pane returns", () => {
  it("restores the scrolled list position and row focus after Back to Templates and Close", async () => {
    void desktopViewport();
    const mock = installTauri();
    const templates = templatesFixture(30);
    await openTemplates(mock, templates);

    const main = document.querySelector<HTMLElement>(".main")!;
    const row30 = document.querySelector<HTMLButtonElement>('[data-template-row="tpl-30"]')!;
    await act(async () => {
      row30.scrollIntoView({ block: "end" });
      await settle(100);
    });
    const savedScroll = main.scrollTop;
    expect(savedScroll).toBeGreaterThan(500);

    const launch30 = document.querySelector<HTMLButtonElement>(
      'button[aria-label="Launch Template 30"]',
    )!;
    await click(launch30, "Launch Template 30");
    await waitFor(() => document.querySelector(".launch-page") !== null);
    // The full-height pane clamps the hidden list's scroll container while it is open.
    expect(main.scrollTop).toBe(0);

    await click(button("Back to Templates", true), "Back to Templates");
    await waitFor(() => document.querySelector(".launch-page") === null);
    await settle(100);
    expect(main.scrollTop).toBe(savedScroll);
    const returnedRow = document.querySelector<HTMLButtonElement>('[data-template-row="tpl-30"]')!;
    expect(document.activeElement).toBe(returnedRow);
    const box = returnedRow.getBoundingClientRect();
    expect(box.top).toBeGreaterThanOrEqual(0);
    expect(box.bottom).toBeLessThanOrEqual(window.innerHeight + 1);

    // Close after a successful launch returns through the same restore path.
    await act(async () => {
      main.scrollTop = savedScroll;
      await settle(50);
    });
    await click(
      document.querySelector<HTMLButtonElement>('button[aria-label="Launch Template 30"]')!,
      "Launch Template 30",
    );
    await waitFor(() => document.querySelector(".launch-page") !== null);
    await click(button("Launch sandbox", true), "Launch sandbox");
    await waitFor(() => document.body.innerText.includes("Sandbox launched"));
    await click(button("Close", true), "Close");
    await waitFor(() => document.querySelector(".launch-page") === null);
    await settle(100);
    expect(main.scrollTop).toBe(savedScroll);
    expect(document.activeElement).toBe(document.querySelector('[data-template-row="tpl-30"]'));
  }, 90_000);

  it("returns to the open detail pane with its scroll and heading focus after launch and edit", async () => {
    void desktopViewport();
    const mock = installTauri();
    await openTemplates(mock, [longDetailTemplate()]);

    await click(
      document.querySelector<HTMLButtonElement>('[data-template-row="tpl-detail"]') ?? undefined,
      "Long detail row",
    );
    await waitFor(() => document.querySelector(".template-inspector-host") !== null);
    const scroller = document.querySelector<HTMLElement>(
      ".template-inspector-host .panecontent",
    )!;
    await waitFor(() => scroller.scrollHeight > scroller.clientHeight);
    await act(async () => {
      scroller.scrollTop = scroller.scrollHeight;
      await settle(50);
    });
    const detailScroll = scroller.scrollTop;
    expect(detailScroll).toBeGreaterThan(100);

    const launch = [...document.querySelectorAll<HTMLButtonElement>(".template-inspector-host button")]
      .find((candidate) => accessibleName(candidate).trim() === "Launch")!;
    await click(launch, "detail Launch");
    await waitFor(() => document.querySelector(".launch-page") !== null);
    await click(button("Back to Templates", true), "Back to Templates");
    await waitFor(() => document.querySelector(".launch-page") === null);
    await settle(100);
    expect(document.querySelector(".template-inspector-host")).not.toBeNull();
    expect(document.querySelector("[data-template-row]")).toBeNull();
    expect(scroller.scrollTop).toBe(detailScroll);
    const heading = document.querySelector<HTMLElement>(
      ".template-inspector-host .panehead .pane-title",
    )!;
    expect(document.activeElement).toBe(heading);

    // Edit uses the same pane transition and must return to the detail pane as well.
    const edit = [...document.querySelectorAll<HTMLButtonElement>(".template-inspector-host button")]
      .find((candidate) => accessibleName(candidate).trim() === "Edit")!;
    await click(edit, "detail Edit");
    await waitFor(() => document.querySelector(".catalog-page") !== null);
    await click(button("Back to Templates", true), "Back to Templates from edit");
    await waitFor(() => document.querySelector(".catalog-page") === null);
    await settle(100);
    expect(document.querySelector(".template-inspector-host")).not.toBeNull();
    expect(scroller.scrollTop).toBe(detailScroll);
    expect(document.activeElement).toBe(heading);
  }, 90_000);

  it("keeps normal detail back, create return, and rail navigation working", async () => {
    void desktopViewport();
    const mock = installTauri();
    await openTemplates(mock, templatesFixture(30));

    const main = document.querySelector<HTMLElement>(".main")!;
    await act(async () => {
      document.querySelector<HTMLButtonElement>('[data-template-row="tpl-30"]')!.scrollIntoView();
      await settle(100);
    });
    await click(
      document.querySelector<HTMLButtonElement>('[data-template-row="tpl-30"]') ?? undefined,
      "Template 30 row",
    );
    await waitFor(() => document.querySelector(".template-inspector-host") !== null);
    await click(button("Back to Templates", true), "Back to Templates");
    await waitFor(() => document.querySelector(".template-inspector-host") === null);
    await settle(100);
    expect(document.activeElement).toBe(document.querySelector('[data-template-row="tpl-30"]'));

    await act(async () => {
      main.scrollTop = 0;
      await settle(50);
    });
    await click(
      buttons().find((candidate) => candidate.textContent?.trim() === "Create template"),
      "Create template",
    );
    await waitFor(() => document.querySelector(".catalog-page") !== null);
    await click(button("Back to Templates", true), "Back to Templates from create");
    await waitFor(() => document.querySelector(".catalog-page") === null);
    await settle(100);
    expect(main.scrollTop).toBe(0);
    expect(document.activeElement?.textContent?.trim()).toBe("Create template");

    await click(button("Sandboxes"), "Sandboxes rail button");
    await waitFor(() => document.querySelector('[data-template-row="tpl-30"]') === null);
    await click(button("Templates", true), "Templates rail button");
    await waitFor(() => document.querySelector('[data-template-row="tpl-30"]') !== null);
  }, 90_000);
});
