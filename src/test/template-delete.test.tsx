/** Deleting a template closes its detail pane; keyboard focus must remain on a surviving control only after the list refresh settles, and cancelling or pressing Escape must still restore the inspector trigger. */

import { afterEach, describe, expect, it } from "vite-plus/test";
import { userEvent } from "vite-plus/test/browser";
import { act } from "react";
import type { SavedTemplateDto } from "../domain/ipc/templates";
import TemplatesPage from "../features/templates/components/TemplatesPage";
import { templatesResponse } from "./fixtures";
import { desktopViewport, installTauri, mountApp, type Mounted } from "./mount";
import { settle, waitFor } from "./wait";

let mounted: Mounted | null = null;
afterEach(() => {
  mounted?.unmount();
  mounted = null;
});

const button = (label: string) =>
  [...document.querySelectorAll<HTMLButtonElement>("button")].find(
    (candidate) =>
      (candidate.getAttribute("aria-label") ?? candidate.textContent ?? "")
        .replace(/\s+/g, " ")
        .trim() === label,
  );

const row = (id: string) =>
  document.querySelector<HTMLButtonElement>(`[data-template-row="${id}"]`);

const click = async (element: Element | null | undefined, label: string) => {
  expect(element, `no control labelled ${label}`).toBeDefined();
  await act(async () => {
    (element as HTMLElement).click();
    await settle(50);
  });
};

const thirdTemplate: SavedTemplateDto = {
  ...structuredClone(templatesResponse[1]),
  id: "tpl-3",
  name: "Notebook",
  path: "/home/user/.local/share/sandy/templates/notebook.yaml",
};

const mountTemplates = (templates: SavedTemplateDto[]) => {
  const mock = installTauri();
  let current = structuredClone(templates);
  const deleted: string[] = [];
  mock.handle("list_templates", () => structuredClone(current));
  mock.handle("template_warnings", () => []);
  mock.handle("delete_template", (args) => {
    deleted.push(String(args.id));
    current = current.filter((template) => template.id !== args.id);
  });
  mounted = mountApp(
    <TemplatesPage onCreate={() => {}} onEdit={() => {}} onLaunch={() => {}} />,
    mock,
  );
  return { mock, deleted };
};

describe("template delete focus", () => {
  it("waits for the refresh to settle before focusing the next surviving row", async () => {
    void desktopViewport();
    const mock = installTauri();
    let current = structuredClone([...templatesResponse, thirdTemplate]);
    let listCalls = 0;
    let finishRefresh: (() => void) | null = null;

    mock.handle("list_templates", () => {
      listCalls += 1;
      if (listCalls === 2) {
        return new Promise<SavedTemplateDto[]>((resolve) => {
          finishRefresh = () => resolve(structuredClone(current));
        });
      }
      return structuredClone(current);
    });
    mock.handle("template_warnings", () => []);
    mock.handle("delete_template", (args) => {
      current = current.filter((template) => template.id !== args.id);
    });

    mounted = mountApp(
      <TemplatesPage onCreate={() => {}} onEdit={() => {}} onLaunch={() => {}} />,
      mock,
    );

    await waitFor(() => row("tpl-2") !== null);
    await click(row("tpl-2"), "Scratch row");
    await waitFor(() => button("Delete") !== undefined);
    await click(button("Delete"), "Delete");
    await waitFor(() => document.querySelector("dialog[open]") !== null);
    await click(button("Delete template"), "Delete template");
    await waitFor(() => document.querySelector("dialog[open]") === null);
    await waitFor(() => finishRefresh !== null);

    // The stale list still contains the deleted row while the refresh is pending, but focus must not land on it.
    await waitFor(() => row("tpl-2") !== null);
    expect(document.activeElement).not.toBe(row("tpl-2"));

    await act(async () => {
      finishRefresh!();
      await settle(50);
    });
    await waitFor(() => row("tpl-2") === null);
    await waitFor(() => document.activeElement === row("tpl-3"));
    expect(document.activeElement?.getAttribute("aria-label")).toBeNull();
    expect(document.activeElement?.textContent).toContain("Notebook");
  }, 60_000);

  it("focuses the previous surviving row when deleting the last row in the list", async () => {
    void desktopViewport();
    const { deleted } = mountTemplates(structuredClone(templatesResponse));

    await waitFor(() => row("tpl-2") !== null);
    await click(row("tpl-2"), "Scratch row");
    await waitFor(() => button("Delete") !== undefined);
    await click(button("Delete"), "Delete");
    await waitFor(() => document.querySelector("dialog[open]") !== null);
    await click(button("Delete template"), "Delete template");

    await waitFor(() => row("tpl-2") === null);
    await waitFor(() => document.activeElement === row("tpl-1"));
    expect(deleted).toEqual(["tpl-2"]);
    expect(document.body.innerText).toContain("Saved on this computer");
  }, 60_000);

  it("focuses the search field when deleting the last template into the empty state", async () => {
    void desktopViewport();
    mountTemplates(structuredClone([templatesResponse[1]]));

    await waitFor(() => row("tpl-2") !== null);
    await click(row("tpl-2"), "Scratch row");
    await waitFor(() => button("Delete") !== undefined);
    await click(button("Delete"), "Delete");
    await waitFor(() => document.querySelector("dialog[open]") !== null);
    await click(button("Delete template"), "Delete template");

    await waitFor(() => row("tpl-2") === null);
    await waitFor(() =>
      document.body.innerText.includes("A starting point worth keeping"),
    );
    const search = document.querySelector<HTMLInputElement>(
      'input[aria-label="Search templates"]',
    );
    await waitFor(() => document.activeElement === search);
    expect(search?.offsetParent).not.toBeNull();
  }, 60_000);

  it("focuses the search field when deleting the last matching row while a search is active", async () => {
    void desktopViewport();
    mountTemplates(structuredClone(templatesResponse));

    await waitFor(() => row("tpl-2") !== null);
    const search = document.querySelector<HTMLInputElement>(
      'input[aria-label="Search templates"]',
    )!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(
        search,
        "scratch",
      );
      search.dispatchEvent(new Event("input", { bubbles: true }));
      await settle(50);
    });
    await waitFor(() => row("tpl-1") === null && row("tpl-2") !== null);

    await click(row("tpl-2"), "Scratch row");
    await waitFor(() => button("Delete") !== undefined);
    await click(button("Delete"), "Delete");
    await waitFor(() => document.querySelector("dialog[open]") !== null);
    await click(button("Delete template"), "Delete template");

    await waitFor(() => document.body.innerText.includes("No matching templates"));
    await waitFor(
      () =>
        document.activeElement ===
        document.querySelector('input[aria-label="Search templates"]'),
    );
    expect(document.querySelector<HTMLInputElement>('input[aria-label="Search templates"]')?.value).toBe(
      "scratch",
    );
  }, 60_000);

  it("closes the delete flow and focuses the search field when the post-delete refresh fails", async () => {
    void desktopViewport();
    const mock = installTauri();
    let listCalls = 0;
    mock.handle("list_templates", () => {
      listCalls += 1;
      if (listCalls === 2) throw new Error("permission denied");
      return structuredClone([templatesResponse[1]]);
    });
    mock.handle("template_warnings", () => []);
    mock.handle("delete_template", () => {});

    mounted = mountApp(
      <TemplatesPage onCreate={() => {}} onEdit={() => {}} onLaunch={() => {}} />,
      mock,
    );

    await waitFor(() => row("tpl-2") !== null);
    await click(row("tpl-2"), "Scratch row");
    await waitFor(() => button("Delete") !== undefined);
    await click(button("Delete"), "Delete");
    await waitFor(() => document.querySelector("dialog[open]") !== null);
    await click(button("Delete template"), "Delete template");

    await waitFor(() => document.querySelector("dialog[open]") === null);
    await waitFor(() => document.body.innerText.includes("Couldn’t load saved templates."));
    const search = document.querySelector<HTMLInputElement>(
      'input[aria-label="Search templates"]',
    );
    await waitFor(() => document.activeElement === search);
  }, 60_000);

  it("restores focus to the inspector Delete button on Cancel and Escape", async () => {
    void desktopViewport();
    mountTemplates(structuredClone(templatesResponse));

    await waitFor(() => row("tpl-2") !== null);
    await click(row("tpl-2"), "Scratch row");
    await waitFor(() => button("Delete") !== undefined);
    const trigger = button("Delete")!;

    await click(trigger, "Delete");
    await waitFor(() => document.querySelector("dialog[open]") !== null);
    await click(button("Cancel"), "Cancel");
    await waitFor(() => document.querySelector("dialog[open]") === null);
    await waitFor(() => document.activeElement === trigger);
    expect(document.querySelector('section[aria-label="Template overview"]')).not.toBeNull();

    await click(trigger, "Delete");
    await waitFor(() => document.querySelector("dialog[open]") !== null);
    await act(async () => {
      await userEvent.keyboard("{Escape}");
      await settle(50);
    });
    await waitFor(() => document.querySelector("dialog[open]") === null);
    await waitFor(() => document.activeElement === trigger);
  }, 60_000);
});
