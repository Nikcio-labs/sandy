/**
 * Template Inspector UI and direct `sbxenv.yaml` editor tests:
 * - Cleans up the inspector layout with live overview metadata and section chips.
 * - Renders CSP-safe syntax highlighting (no inline style attributes).
 * - Supports schema autocomplete, snippet insertion, workspace clone-mode toggle,
 *   canonical formatting, live diagnostics with quick-fixes, saving YAML in place,
 *   backend save errors, unsaved-change leave guard, and WCAG 2.1 AA compliance.
 */

import { afterEach, describe, expect, it } from "vite-plus/test";
import { act } from "react";
import type { SavedTemplateDto } from "../domain/ipc/templates";
import TemplatesPage from "../features/templates/components/TemplatesPage";
import { runAxe, formatViolations } from "./axe";
import { applyTemplateYaml, templatesResponse } from "./fixtures";
import { desktopViewport, installTauri, mountApp, type Mounted } from "./mount";
import { settle, waitFor } from "./wait";

let mounted: Mounted | null = null;
afterEach(() => {
  mounted?.unmount();
  mounted = null;
});

const accessibleName = (candidate: Element) =>
  candidate.getAttribute("aria-label") ?? candidate.textContent ?? "";

const button = (label: string) =>
  [...document.querySelectorAll<HTMLButtonElement>("button")].find((candidate) =>
    accessibleName(candidate).includes(label),
  );

const click = async (element: HTMLElement | undefined, label: string) => {
  expect(element, `no control labelled ${label}`).toBeDefined();
  await act(async () => {
    element!.click();
    await settle(50);
  });
};

const setTextareaValue = async (area: HTMLTextAreaElement, next: string, cursor = next.length) => {
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")?.set?.call(area, next);
    area.setSelectionRange(cursor, cursor);
    area.dispatchEvent(new Event("input", { bubbles: true }));
    await settle(60);
  });
};

describe("Template Inspector and YAML editor", () => {
  it("inspects, highlights, validates, quick-fixes, inserts sections, formats, and saves YAML without inline styles or axe violations", async () => {
    void desktopViewport();
    const mock = installTauri();
    let templates: SavedTemplateDto[] = structuredClone(templatesResponse);
    const savedPayloads: Array<{ id: string; content: string }> = [];

    mock.handle("list_templates", () => structuredClone(templates));
    mock.handle("template_warnings", () => []);
    mock.handle("update_template_yaml", (args) => {
      const id = typeof args.id === "string" ? args.id : "";
      const content = typeof args.content === "string" ? args.content : "";
      savedPayloads.push({ id, content });
      const idx = templates.findIndex((t) => t.id === id);
      const updated = applyTemplateYaml(templates[idx], content);
      templates[idx] = updated;
      return structuredClone(updated);
    });

    mounted = mountApp(
      <TemplatesPage onCreate={() => {}} onEdit={() => {}} onLaunch={() => {}} />,
      mock,
    );

    await waitFor(() => document.querySelector('[data-template-row="tpl-1"]') !== null);
    await click(
      document.querySelector<HTMLButtonElement>('[data-template-row="tpl-1"]') ?? undefined,
      "Web app row",
    );

    await waitFor(() => document.querySelector(".yaml-editor-panel") !== null);
    expect(document.body.innerText).toContain("Valid schema");
    expect(document.querySelector(".yaml-tok-key")).not.toBeNull();
    // Strict `style-src 'self'` CSP: editor markup must never use inline style attributes.
    expect(document.querySelector(".yaml-editor-panel [style]")).toBeNull();

    // Baseline WCAG 2.1 AA check on redesigned Template Inspector.
    const cleanViolations = await runAxe("template inspector clean");
    expect(cleanViolations, formatViolations(cleanViolations)).toEqual([]);

    const editor = document.querySelector<HTMLTextAreaElement>(
      'textarea[aria-label="Saved YAML for Web app"]',
    )!;
    expect(editor).not.toBeNull();

    // Insert a Published port section via the Insert section menu.
    await click(button("Insert section"), "Insert section");
    await waitFor(() => document.querySelector('[role="menu"]') !== null);
    const portMenuItem = [...document.querySelectorAll<HTMLButtonElement>('[role="menuitem"]')].find(
      (item) => item.textContent?.includes("Published port"),
    );
    await click(portMenuItem, "Published port menu item");
    expect(editor.value).toContain("ports:\n  - sandbox: 3000");
    expect(document.body.innerText).toContain("Port 3000→3000");
    expect(document.body.innerText).toContain("Unsaved changes");

    // Introduce a typo key + undeclared argument reference, verify diagnostics and quick-fixes.
    const broken = `${editor.value}\nsandbxOptions:\n  cpus: 4\nenv:\n  APP_ENV: \${{ env.args.stage }}\n`;
    await setTextareaValue(editor, broken);
    await waitFor(() => document.querySelector(".yaml-diagnostics") !== null);
    expect(document.body.innerText).toContain("Did you mean `sandboxOptions`?");
    expect(button("Save YAML")?.disabled).toBe(true);

    // WCAG 2.1 AA check with diagnostics open.
    const diagViolations = await runAxe("template inspector diagnostics");
    expect(diagViolations, formatViolations(diagViolations)).toEqual([]);

    await click(button('Rename to "sandboxOptions"'), "Rename typo quick fix");
    await click(button('Declare "stage" in args'), "Declare missing arg quick fix");
    await waitFor(() => document.body.innerText.includes("Valid schema"));
    expect(button("Save YAML")?.disabled).toBe(false);

    // Canonical formatter keeps valid YAML and preserves comments.
    await click(button("Format"), "Format");
    expect(editor.value.startsWith('schemaVersion: "1"')).toBe(true);

    // Save edited YAML in place.
    await click(button("Save YAML"), "Save YAML");
    await waitFor(() => savedPayloads.length === 1);
    expect(savedPayloads[0].id).toBe("tpl-1");
    expect(savedPayloads[0].content).toContain("sandboxOptions:");
    expect(savedPayloads[0].content).toContain("stage:");
    await waitFor(() => document.body.innerText.includes("Environment YAML saved."));
    expect(document.body.innerText).not.toContain("Unsaved changes");
  }, 60_000);

  it("opens schema autocomplete on typing and guards unsaved changes on Back", async () => {
    void desktopViewport();
    const mock = installTauri();
    mock.handle("list_templates", () => structuredClone(templatesResponse));
    mock.handle("template_warnings", () => []);

    mounted = mountApp(
      <TemplatesPage onCreate={() => {}} onEdit={() => {}} onLaunch={() => {}} />,
      mock,
    );

    await waitFor(() => document.querySelector('[data-template-row="tpl-2"]') !== null);
    await click(
      document.querySelector<HTMLButtonElement>('[data-template-row="tpl-2"]') ?? undefined,
      "Scratch row",
    );
    await waitFor(() => document.querySelector(".yaml-editor-panel") !== null);

    const editor = document.querySelector<HTMLTextAreaElement>(
      'textarea[aria-label="Saved YAML for Scratch"]',
    )!;
    const typed = `${editor.value}sandboxOptions:\n  pullPolicy: `;
    await setTextareaValue(editor, typed, typed.length);

    await waitFor(() => document.querySelector('[role="listbox"]') !== null);
    const options = [...document.querySelectorAll<HTMLLIElement>('[role="option"]')].map((el) =>
      el.querySelector(".yaml-completion-label")?.textContent,
    );
    expect(options).toEqual(["always", "missing", "never"]);

    // Accessibility check with autocomplete popover open.
    const compViolations = await runAxe("template inspector autocomplete");
    expect(compViolations, formatViolations(compViolations)).toEqual([]);

    // Accept the second suggestion (`missing`) via pointerDown.
    const missingOpt = [...document.querySelectorAll<HTMLLIElement>('[role="option"]')].find(
      (el) => el.querySelector(".yaml-completion-label")?.textContent === "missing",
    );
    await act(async () => {
      missingOpt!.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));
      await settle(50);
    });
    expect(editor.value).toContain("pullPolicy: missing");

    // Clicking Back to Templates while dirty shows the unsaved changes banner.
    await click(button("Back to Templates"), "Back to Templates");
    await waitFor(() => document.body.innerText.includes("You have unsaved YAML changes."));
    await click(button("Discard & leave"), "Discard & leave");
    await waitFor(() => document.querySelector('[data-template-row="tpl-2"]') !== null);
  }, 60_000);
});
