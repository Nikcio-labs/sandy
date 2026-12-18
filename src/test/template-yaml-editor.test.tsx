/**
 * Template Inspector UI and right-hand Advanced `sbxenv.yaml` sidebar tests:
 * - Keeps the inspect pane focused on the live overview, with the YAML editor
 *   tucked behind the right-hand **Advanced** slide-over sidebar.
 * - Guarantees pixel-locked alignment between the transparent `<textarea>` and
 *   syntax-highlighted `<pre>` even on long, scrolled 45-line files (zero
 *   internal textarea scrollbars and identical font metrics).
 * - Exercises CSP-safe syntax highlighting (no inline style attributes), schema
 *   autocomplete, section insertion, canonical formatting, diagnostics with
 *   quick-fixes, saving YAML in place, unsaved-change leave guard, and WCAG 2.1 AA.
 */

import { afterEach, describe, expect, it } from "vite-plus/test";
import { page } from "vite-plus/test/browser";
import { act } from "react";
import App from "../App";
import type { SavedTemplateDto } from "../domain/ipc/templates";
import TemplatesPage from "../features/templates/components/TemplatesPage";
import { ANALYSIS_DEPTH_MESSAGE } from "../features/templates/yaml/analyze";
import { runAxe, formatViolations } from "./axe";
import { applyTemplateYaml, localTemplateFixture, templatesResponse } from "./fixtures";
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

describe("Template Inspector and Advanced YAML sidebar", () => {
  it("opens the YAML editor in the Advanced sidebar, validates, quick-fixes, inserts sections, formats, and saves without inline styles or axe violations", async () => {
    void desktopViewport();
    const mock = installTauri();
    let templates: SavedTemplateDto[] = structuredClone(templatesResponse);
    const savedPayloads: Array<{ id: string; content: string }> = [];

    mock.handle("list_templates", () => structuredClone(templates));
    mock.handle("template_warnings", () => []);
    mock.handle("update_template_yaml", (args) => {
      expect(args.expectedContent).toBe(templates[0].content);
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

    await waitFor(() => document.querySelector(".template-overview") !== null);
    // YAML editor stays tucked inside the Advanced sidebar until opened.
    expect(document.querySelector(".template-advanced-drawer")).toBeNull();
    expect(button("Advanced")).toBeDefined();

    // Baseline WCAG 2.1 AA check on the redesigned Template Inspector overview.
    const overviewViolations = await runAxe("template inspector overview");
    expect(overviewViolations, formatViolations(overviewViolations)).toEqual([]);

    // Open the right-hand Advanced sidebar.
    await click(button("Advanced"), "Advanced");
    await waitFor(() => document.querySelector(".template-advanced-drawer") !== null);
    expect(document.body.innerText).toContain("Valid schema");
    expect(document.querySelector(".yaml-tok-key")).not.toBeNull();
    // Strict `style-src 'self'` CSP: editor markup must never use inline style attributes.
    expect(document.querySelector(".template-advanced-drawer [style]")).toBeNull();
    // Toolbar and footer stay minimal: no Insert section button, no Suggest button, no schema blurb.
    expect(button("Insert section")).toBeUndefined();
    expect(button("Suggest")).toBeUndefined();
    expect(document.querySelector(".yaml-inspector-doc")).toBeNull();

    const drawerViolations = await runAxe("template inspector advanced drawer");
    expect(drawerViolations, formatViolations(drawerViolations)).toEqual([]);

    const editor = document.querySelector<HTMLTextAreaElement>(
      'textarea[aria-label="Saved YAML for Web app"]',
    )!;
    expect(editor).not.toBeNull();

    const scroller = document.querySelector<HTMLDivElement>(".yaml-scroll")!;
    const rectBefore = scroller.getBoundingClientRect();

    // Introduce a typo key + undeclared argument reference; editor geometry must not shift (0 CLS).
    const broken = `${editor.value}\nports:\n  - sandbox: 3000\n    host: 3000\nsandbxOptions:\n  cpus: 4\nenv:\n  APP_ENV: \${{ env.args.stage }}\n`;
    await setTextareaValue(editor, broken);
    expect(document.body.innerText).toContain("Unsaved changes");
    expect(button("Save YAML")?.disabled).toBe(true);
    // Diagnostics stay collapsed in the toolbar pill by default so typing never causes layout shift.
    expect(document.querySelector(".yaml-diagnostics-popover")).toBeNull();

    const rectWithErrors = scroller.getBoundingClientRect();
    expect(Math.abs(rectWithErrors.top - rectBefore.top)).toBeLessThan(0.5);
    expect(Math.abs(rectWithErrors.height - rectBefore.height)).toBeLessThan(0.5);

    // Click the toolbar errors badge to open the floating Problems popover (still 0 CLS).
    await click(button("2 errors"), "2 errors status badge");
    await waitFor(() => document.querySelector(".yaml-diagnostics-popover") !== null);
    expect(document.body.innerText).toContain("Did you mean `sandboxOptions`?");
    const rectWithPopover = scroller.getBoundingClientRect();
    expect(Math.abs(rectWithPopover.top - rectBefore.top)).toBeLessThan(0.5);
    expect(Math.abs(rectWithPopover.height - rectBefore.height)).toBeLessThan(0.5);

    const diagViolations = await runAxe("template inspector advanced diagnostics");
    expect(diagViolations, formatViolations(diagViolations)).toEqual([]);

    await click(button('Rename to "sandboxOptions"'), "Rename typo quick fix");
    await click(button('Declare "stage" in args'), "Declare missing arg quick fix");
    await waitFor(() => document.body.innerText.includes("Valid schema"));
    expect(button("Save YAML")?.disabled).toBe(false);
    const rectAfterFix = scroller.getBoundingClientRect();
    expect(Math.abs(rectAfterFix.top - rectBefore.top)).toBeLessThan(0.5);
    expect(Math.abs(rectAfterFix.height - rectBefore.height)).toBeLessThan(0.5);

    // Canonical formatter keeps valid YAML.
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
    await click(button("Close advanced YAML editor"), "Close advanced");
    expect(document.body.innerText).toContain("Custom YAML");
    expect(button("Edit")).toBeUndefined();
  }, 60_000);

  it("keeps the pasted draft and blocks Save when the document nests past the analysis budget", async () => {
    void desktopViewport();
    const mock = installTauri();
    mock.handle("list_templates", () => structuredClone(templatesResponse));
    mock.handle("template_warnings", () => []);

    mounted = mountApp(
      <TemplatesPage onCreate={() => {}} onEdit={() => {}} onLaunch={() => {}} />,
      mock,
    );

    await waitFor(() => document.querySelector('[data-template-row="tpl-1"]') !== null);
    await click(
      document.querySelector<HTMLButtonElement>('[data-template-row="tpl-1"]') ?? undefined,
      "Web app row",
    );
    await click(button("Advanced"), "Advanced");
    await waitFor(() => document.querySelector(".yaml-editor-panel") !== null);

    // Chromium only overflows around 16,000 levels, so a shallower paste would not regress.
    const deepYaml = `schemaVersion: "1"\nagent: shell\nports: ${"[".repeat(20_000)}${"]".repeat(20_000)}\n`;
    const area = document.querySelector<HTMLTextAreaElement>(
      'textarea[aria-label="Saved YAML for Web app"]',
    )!;
    await setTextareaValue(area, deepYaml);

    // The render survives the paste: the shell, the editor, and the draft are still there.
    expect(document.querySelector(".yaml-editor-panel")).not.toBeNull();
    expect(document.getElementById("root")?.childElementCount).toBeGreaterThan(0);
    expect(document.body.innerText).toContain("Unsaved changes");
    expect(button("Save YAML")?.disabled).toBe(true);
    expect(area.value).toBe(deepYaml);

    await click(document.querySelector<HTMLButtonElement>(".yaml-status-btn") ?? undefined, "Problems");
    await waitFor(() => document.querySelector(".yaml-diagnostics-popover") !== null);
    expect(document.body.innerText).toContain(ANALYSIS_DEPTH_MESSAGE);
    expect(area.value).toBe(deepYaml);
  }, 60_000);

  it("keeps the active suggestion in sync and guards navigation through the rail", async () => {
    void desktopViewport();
    mounted = mountApp(<App />, installTauri());
    await waitFor(() => button("Templates") !== undefined);
    await click(button("Templates"), "Templates");
    await waitFor(() => button("Scratch") !== undefined);
    await click(button("Scratch"), "Scratch");
    await click(button("Advanced"), "Advanced");
    const area = document.querySelector<HTMLTextAreaElement>("textarea.yaml-input")!;
    const prefix = 'schemaVersion: "1"\nname: draft\nagent: ';
    await setTextareaValue(area, prefix);
    const press = async (key: string) => {
      await act(async () => {
        area.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true }));
        await settle();
      });
    };
    await press("ArrowUp");
    const label = document.querySelector('[role="option"][aria-selected="true"] .yaml-completion-label');
    expect(label?.textContent).toBe("shell");
    await press("Enter");
    expect(area.value).toBe(prefix + label!.textContent);
    await click(button("Close advanced YAML editor"), "Close advanced");
    const settings = () => document.querySelector<HTMLButtonElement>('.rail [aria-label="Settings"]')!;
    await click(settings(), "Settings");
    await click(button("Keep editing"), "Keep editing");
    expect(document.querySelector<HTMLTextAreaElement>("textarea.yaml-input")?.value).toBe(area.value);
    await click(button("Close advanced YAML editor"), "Close advanced");
    await click(settings(), "Settings");
    await click(button("Discard & leave"), "Discard & leave");
    expect(settings().getAttribute("aria-current")).toBe("page");
  });

  it("accepts a whole-token value completion and declines a key completion mid-key", async () => {
    void desktopViewport();
    mounted = mountApp(<App />, installTauri());
    await waitFor(() => button("Templates") !== undefined);
    await click(button("Templates"), "Templates");
    await waitFor(() => button("Scratch") !== undefined);
    await click(button("Scratch"), "Scratch");
    await click(button("Advanced"), "Advanced");
    const area = document.querySelector<HTMLTextAreaElement>("textarea.yaml-input")!;
    const press = async (key: string, init: KeyboardEventInit = {}) => {
      await act(async () => {
        area.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, ...init }));
        await settle();
      });
    };

    // `agent: cla|ude` must accept as `agent: claude`, not `agent: claudeude`.
    const base = 'schemaVersion: "1"\nname: draft\nagent: claude\n';
    const caret = base.indexOf("agent: cla") + "agent: cla".length;
    await setTextareaValue(area, base, caret);
    await press(" ", { code: "Space", ctrlKey: true });
    await waitFor(() => document.querySelector('[role="listbox"]') !== null);
    const labels = [...document.querySelectorAll('[role="option"] .yaml-completion-label')].map(
      (el) => el.textContent,
    );
    expect(labels).toEqual(["claude"]);
    await press("Enter");
    expect(area.value).toBe(base);
    expect(area.selectionStart).toBe(base.indexOf("agent: claude") + "agent: claude".length);

    // Inside an existing key there is nothing to accept: key snippets carry their own `: `, so the popup stays closed and Enter only indents.
    const keyDoc = 'schemaVersion: "1"\nname: draft\n';
    const keyCaret = keyDoc.indexOf("name") + 2;
    await setTextareaValue(area, keyDoc, keyCaret);
    await press(" ", { code: "Space", ctrlKey: true });
    expect(document.querySelector('[role="listbox"]')).toBeNull();
    await press("Enter");
    // Enter falls through to smart indent, so only a newline is added; no key snippet (which would have produced `name: me: draft`) is accepted.
    expect(area.value).toBe(`${keyDoc.slice(0, keyCaret)}\n${keyDoc.slice(keyCaret)}`);
  }, 60_000);

  it("keeps textarea and syntax highlight overlay pixel-aligned on long scrolled files", async () => {
    void desktopViewport();
    const mock = installTauri();
    const longYaml = [
      'schemaVersion: "1"',
      "name: alignment-check",
      "agent: claude",
      "workspace: /home/user/projects/very-long-workspace-directory-name-to-trigger-horizontal-scrolling",
      "env:",
      ...Array.from({ length: 35 }, (_, i) => `  VAR_${i + 1}: value-${i + 1}-with-extra-width`),
      "additionalWorkspaces:",
      "  - path: ../shared",
      "    target: /workspace/shared",
      "    readOnly: true",
      "",
    ].join("\n");
    const longTemplate: SavedTemplateDto = {
      ...structuredClone(templatesResponse[0]),
      content: longYaml,
    };

    mock.handle("list_templates", () => [longTemplate]);
    mock.handle("template_warnings", () => []);

    mounted = mountApp(
      <TemplatesPage onCreate={() => {}} onEdit={() => {}} onLaunch={() => {}} />,
      mock,
    );

    await waitFor(() => document.querySelector('[data-template-row="tpl-1"]') !== null);
    await click(
      document.querySelector<HTMLButtonElement>('[data-template-row="tpl-1"]') ?? undefined,
      "Web app row",
    );
    await click(button("Advanced"), "Advanced");
    await waitFor(() => document.querySelector(".yaml-scroll") !== null);

    const scroller = document.querySelector<HTMLDivElement>(".yaml-scroll")!;
    const pre = document.querySelector<HTMLPreElement>(".yaml-highlight")!;
    const area = document.querySelector<HTMLTextAreaElement>(".yaml-input")!;

    // Scroll all the way down and right inside the single scroll container.
    await act(async () => {
      scroller.scrollTop = scroller.scrollHeight;
      scroller.scrollLeft = 80;
      await settle(50);
    });

    // Neither layer may scroll independently; their boxes and font metrics must match identically.
    expect(area.scrollTop).toBe(0);
    expect(area.scrollLeft).toBe(0);

    const preRect = pre.getBoundingClientRect();
    const areaRect = area.getBoundingClientRect();
    expect(Math.abs(areaRect.top - preRect.top)).toBeLessThan(0.5);
    expect(Math.abs(areaRect.left - preRect.left)).toBeLessThan(0.5);
    expect(Math.abs(areaRect.width - preRect.width)).toBeLessThan(0.5);
    expect(Math.abs(areaRect.height - preRect.height)).toBeLessThan(0.5);

    const preStyle = getComputedStyle(pre);
    const areaStyle = getComputedStyle(area);
    expect(areaStyle.fontFamily).toBe(preStyle.fontFamily);
    expect(areaStyle.fontSize).toBe(preStyle.fontSize);
    expect(areaStyle.lineHeight).toBe(preStyle.lineHeight);
    expect(areaStyle.fontWeight).toBe(preStyle.fontWeight);
    expect(areaStyle.paddingTop).toBe(preStyle.paddingTop);
    expect(areaStyle.paddingLeft).toBe(preStyle.paddingLeft);
  }, 60_000);

  it("opens schema autocomplete on typing, preserves unsaved dot when closing Advanced, and guards Back", async () => {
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
    await click(button("Advanced"), "Advanced");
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

    const compViolations = await runAxe("template inspector autocomplete");
    expect(compViolations, formatViolations(compViolations)).toEqual([]);

    const missingOpt = [...document.querySelectorAll<HTMLLIElement>('[role="option"]')].find(
      (el) => el.querySelector(".yaml-completion-label")?.textContent === "missing",
    );
    await act(async () => {
      missingOpt!.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));
      await settle(50);
    });
    expect(editor.value).toContain("pullPolicy: missing");

    // Closing the Advanced sidebar preserves the draft and lights up the unsaved dot.
    await click(button("Close advanced YAML editor"), "Close advanced");
    await waitFor(() => document.querySelector(".template-advanced-drawer") === null);
    expect(document.querySelector(".template-advanced-dot")).not.toBeNull();

    // Clicking Back to Templates while dirty shows the unsaved changes banner.
    await click(button("Back to Templates"), "Back to Templates");
    await waitFor(() => document.body.innerText.includes("You have unsaved YAML changes."));
    await click(button("Discard & leave"), "Discard & leave");
    await waitFor(() => document.querySelector('[data-template-row="tpl-2"]') !== null);
  }, 60_000);

  it("edits a CRLF linked template in LF space and saves CRLF back", async () => {
    void desktopViewport();
    const mock = installTauri();
    const crlfContent = [
      'schemaVersion: "1"',
      "name: crlf-app",
      "agent: sh",
      "workspace: /tmp/app",
      "env:",
      "  FOO: bar",
      "",
    ].join("\r\n");
    const template: SavedTemplateDto = {
      ...structuredClone(localTemplateFixture),
      id: "tpl-crlf",
      name: "crlf-app",
      path: "/home/user/projects/crlf-app/sbxenv.yaml",
      agent: "sh",
      workspace: "/tmp/app",
      workspace_clone: false,
      additional_workspaces: [],
      kit_version: null,
      content: crlfContent,
      mcp_servers: [],
    };
    let templates: SavedTemplateDto[] = [template];
    const payloads: Array<{ expectedContent: string; content: string }> = [];

    mock.handle("list_templates", () => structuredClone(templates));
    mock.handle("template_warnings", () => []);
    mock.handle("update_template_yaml", (args) => {
      payloads.push({
        expectedContent: String(args.expectedContent),
        content: String(args.content),
      });
      const index = templates.findIndex((candidate) => candidate.id === args.id);
      const updated = applyTemplateYaml(templates[index], String(args.content));
      templates = [updated];
      return structuredClone(updated);
    });

    mounted = mountApp(
      <TemplatesPage onCreate={() => {}} onEdit={() => {}} onLaunch={() => {}} />,
      mock,
    );

    await waitFor(() => document.querySelector('[data-template-row="tpl-crlf"]') !== null);
    await click(
      document.querySelector<HTMLButtonElement>('[data-template-row="tpl-crlf"]') ?? undefined,
      "crlf-app row",
    );
    await waitFor(() => document.querySelector(".template-overview") !== null);

    // A CRLF file is not dirty just because the draft is LF: Launch stays enabled.
    expect(button("Launch")?.disabled).toBe(false);
    expect(document.querySelector(".template-advanced-dot")).toBeNull();
    expect(document.body.innerText).not.toContain("Unsaved changes");

    await click(button("Advanced"), "Advanced");
    await waitFor(() => document.querySelector("textarea.yaml-input") !== null);
    const area = document.querySelector<HTMLTextAreaElement>("textarea.yaml-input")!;
    const lfContent = crlfContent.replace(/\r\n?/g, "\n");
    const lineStart = (line: number) =>
      lfContent
        .split("\n")
        .slice(0, line - 1)
        .reduce((offset, text) => offset + text.length + 1, 0);

    // The textarea API is LF-only and the draft matches it, so the editor is clean.
    expect(area.value).toBe(lfContent);
    expect(area.value).not.toContain("\r");
    expect(document.body.innerText).not.toContain("Unsaved changes");
    expect(document.querySelector(".template-advanced-dot")).toBeNull();
    expect(button("Launch")?.disabled).toBe(false);

    // Gutter jump to `agent: sh` and the env chip jump use LF offsets.
    const gutter = [...document.querySelectorAll<HTMLElement>(".yaml-gutter-line")];
    await act(async () => {
      gutter[2].dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
      await settle(60);
    });
    expect(area.selectionStart).toBe(lineStart(3));
    expect(area.value.slice(area.selectionStart, area.selectionStart + 6)).toBe("agent:");

    await click(button("1 env var"), "env section chip");
    await waitFor(() => area.selectionStart === lineStart(5));
    expect(area.value.slice(area.selectionStart, area.selectionStart + 4)).toBe("env:");

    const agentEnd = lineStart(3) + "agent: sh".length;
    const pressAtAgentEnd = async (key: string, init: KeyboardEventInit = {}) => {
      await act(async () => {
        area.focus();
        area.setSelectionRange(agentEnd, agentEnd);
        area.dispatchEvent(new KeyboardEvent("keydown", { key, ...init, bubbles: true }));
        await settle(60);
      });
    };

    // Tab as the first key inserts after `sh`, not one `\r` early.
    await pressAtAgentEnd("Tab");
    expect(area.value).toContain("agent: sh  \n");
    expect(area.value).not.toContain("\r");
    expect(document.body.innerText).toContain("Unsaved changes");

    await click(button("Revert"), "Revert");
    await waitFor(() => !document.body.innerText.includes("Unsaved changes"));
    expect(area.value).toBe(lfContent);

    // Enter as the first key breaks at the caret instead of splitting `sh`.
    await pressAtAgentEnd("Enter");
    expect(area.value).toContain("agent: sh\n\nworkspace: /tmp/app");
    expect(area.value).not.toContain("agent: s\n");

    await click(button("Revert"), "Revert");
    await waitFor(() => !document.body.innerText.includes("Unsaved changes"));

    // Ctrl+Space as the first action filters on the text before the caret.
    await pressAtAgentEnd(" ", { code: "Space", ctrlKey: true });
    await waitFor(() => document.querySelector('[role="listbox"]') !== null);
    const options = [...document.querySelectorAll<HTMLLIElement>('[role="option"]')].map((item) =>
      item.querySelector(".yaml-completion-label")?.textContent,
    );
    expect(options).toEqual(["shell"]);
    await act(async () => {
      area.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
      await settle(60);
    });
    expect(area.value).toContain("agent: shell\n");
    expect(area.value).not.toContain("claudesh");

    await click(button("Revert"), "Revert");
    await waitFor(() => !document.body.innerText.includes("Unsaved changes"));

    // Saving an edit writes the file's CRLF style back and keeps expectedContent raw.
    const editedLf = lfContent.replace("name: crlf-app", "name: crlf-edited");
    await setTextareaValue(area, editedLf, editedLf.length);
    await waitFor(() => button("Save YAML")?.disabled === false);
    await click(button("Save YAML"), "Save YAML");
    await waitFor(() => payloads.length === 1);
    expect(payloads[0].expectedContent).toBe(crlfContent);
    expect(payloads[0].content).toBe(editedLf.replace(/\n/g, "\r\n"));
    expect(payloads[0].content).not.toContain("\n\n");
    await waitFor(() => !document.body.innerText.includes("Unsaved changes"));
    expect(area.value).toBe(editedLf);

    // A second save still round-trips CRLF instead of settling on LF.
    const secondLf = editedLf.replace("FOO: bar", "FOO: baz");
    await setTextareaValue(area, secondLf, secondLf.length);
    await waitFor(() => button("Save YAML")?.disabled === false);
    await click(button("Save YAML"), "Save YAML");
    await waitFor(() => payloads.length === 2);
    expect(payloads[1].expectedContent).toBe(editedLf.replace(/\n/g, "\r\n"));
    expect(payloads[1].content).toBe(secondLf.replace(/\n/g, "\r\n"));
    await waitFor(() => !document.body.innerText.includes("Unsaved changes"));

    // An external reload while clean still replaces the draft even though the editor holds LF and the new file content is raw CRLF.
    templates = [
      {
        ...templates[0],
        content: secondLf.replace("name: crlf-edited", "name: crlf-external").replace(/\n/g, "\r\n"),
      },
    ];
    mounted.render(
      <TemplatesPage revision={1} onCreate={() => {}} onEdit={() => {}} onLaunch={() => {}} />,
    );
    await waitFor(() => {
      const next = document.querySelector<HTMLTextAreaElement>("textarea.yaml-input");
      return next?.value.includes("name: crlf-external") ?? false;
    });
    expect(document.body.innerText).not.toContain("Unsaved changes");
    expect(document.querySelector(".template-advanced-dot")).toBeNull();
  }, 60_000);

  it("edits a lone-CR template in LF space but saves it as LF", async () => {
    void desktopViewport();
    const mock = installTauri();
    const crContent = 'schemaVersion: "1"\rname: cr-app\ragent: sh\rworkspace: /tmp/cr\r';
    const template: SavedTemplateDto = {
      ...structuredClone(localTemplateFixture),
      id: "tpl-cr",
      name: "cr-app",
      path: "/home/user/projects/cr-app/sbxenv.yaml",
      agent: "sh",
      workspace: "/tmp/cr",
      workspace_clone: false,
      additional_workspaces: [],
      kit_version: null,
      content: crContent,
      mcp_servers: [],
    };
    let templates: SavedTemplateDto[] = [template];
    const payloads: Array<{ expectedContent: string; content: string }> = [];

    mock.handle("list_templates", () => structuredClone(templates));
    mock.handle("template_warnings", () => []);
    mock.handle("update_template_yaml", (args) => {
      payloads.push({
        expectedContent: String(args.expectedContent),
        content: String(args.content),
      });
      const index = templates.findIndex((candidate) => candidate.id === args.id);
      const updated = applyTemplateYaml(templates[index], String(args.content));
      templates = [updated];
      return structuredClone(updated);
    });

    mounted = mountApp(
      <TemplatesPage onCreate={() => {}} onEdit={() => {}} onLaunch={() => {}} />,
      mock,
    );

    await waitFor(() => document.querySelector('[data-template-row="tpl-cr"]') !== null);
    await click(
      document.querySelector<HTMLButtonElement>('[data-template-row="tpl-cr"]') ?? undefined,
      "cr-app row",
    );
    await click(button("Advanced"), "Advanced");
    await waitFor(() => document.querySelector("textarea.yaml-input") !== null);
    const area = document.querySelector<HTMLTextAreaElement>("textarea.yaml-input")!;
    const lfContent = crContent.replace(/\r\n?/g, "\n");
    expect(area.value).toBe(lfContent);
    expect(document.body.innerText).not.toContain("Unsaved changes");
    expect(button("Launch")?.disabled).toBe(false);

    const editedLf = lfContent.replace("name: cr-app", "name: cr-edited");
    await setTextareaValue(area, editedLf, editedLf.length);
    await waitFor(() => button("Save YAML")?.disabled === false);
    await click(button("Save YAML"), "Save YAML");
    await waitFor(() => payloads.length === 1);
    expect(payloads[0].expectedContent).toBe(crContent);
    expect(payloads[0].content).toBe(editedLf);
    expect(payloads[0].content).not.toContain("\r");
  }, 60_000);

  it("keeps schema autocomplete inside the editor at small window heights for pointer and keyboard use", async () => {
    for (const viewport of [
      { width: 600, height: 480 },
      { width: 1280, height: 480 },
    ]) {
      await page.viewport(viewport.width, viewport.height);
      mounted?.unmount();
      mounted = mountApp(<App />, installTauri());
      await waitFor(() => button("Templates") !== undefined);
      await click(button("Templates"), "Templates");
      await waitFor(() => button("Scratch") !== undefined);
      await click(button("Scratch"), "Scratch");
      await click(button("Advanced"), "Advanced");
      const area = document.querySelector<HTMLTextAreaElement>("textarea.yaml-input")!;
      const prefix = 'schemaVersion: "1"\nname: draft\nagent: ';
      await setTextareaValue(area, prefix);
      await waitFor(() => document.querySelector(".yaml-completions") !== null);
      await settle(80);

      const popup = document.querySelector<HTMLDivElement>(".yaml-completions")!;
      const drawer = document.querySelector<HTMLElement>(".template-advanced-drawer")!;
      const stage = document.querySelector<HTMLDivElement>(".yaml-stage-wrap")!;
      const list = document.querySelector<HTMLUListElement>(".yaml-completions-list")!;
      const doc = document.querySelector<HTMLDivElement>(".yaml-completions-doc")!;
      expect(drawer.getAttribute("role")).toBe("dialog");
      expect(popup.parentElement).toBe(drawer);
      expect(drawer.contains(popup)).toBe(true);
      expect(popup.closest('[role="dialog"]')).toBe(drawer);
      expect(getComputedStyle(popup).position).toBe("fixed");
      expect(popup.hasAttribute("style")).toBe(false);
      expect(document.querySelector(".template-advanced-drawer [style]")).toBeNull();
      expect(area.getAttribute("aria-controls")).toBe(list.id);
      expect(area.getAttribute("aria-activedescendant")).toBe(
        document.querySelector(".yaml-completion-item.active")?.id,
      );

      const assertPopupFits = () => {
        const popupRect = popup.getBoundingClientRect();
        const stageRect = stage.getBoundingClientRect();
        expect(popupRect.top).toBeGreaterThanOrEqual(stageRect.top - 0.5);
        expect(popupRect.bottom).toBeLessThanOrEqual(stageRect.bottom + 0.5);
        expect(popupRect.left).toBeGreaterThanOrEqual(stageRect.left - 0.5);
        expect(popupRect.right).toBeLessThanOrEqual(stageRect.right + 0.5);
        expect(popupRect.top).toBeGreaterThanOrEqual(0);
        expect(popupRect.bottom).toBeLessThanOrEqual(window.innerHeight);
        const docRect = doc.getBoundingClientRect();
        expect(doc.textContent?.length).toBeGreaterThan(0);
        expect(docRect.top).toBeGreaterThanOrEqual(stageRect.top - 0.5);
        expect(docRect.bottom).toBeLessThanOrEqual(stageRect.bottom + 0.5);
        expect(docRect.height).toBeGreaterThanOrEqual(24);
        expect(getComputedStyle(doc).overflowY).toBe("auto");
        expect(list.scrollHeight).toBeGreaterThan(list.clientHeight);
        expect(getComputedStyle(list).overflowY).toBe("auto");
      };
      assertPopupFits();

      // Pressing non-option popup areas must keep the textarea focused, preserve its selection, and leave the popup open.
      await act(async () => {
        area.focus();
        area.setSelectionRange(2, 5);
        await settle(20);
      });
      for (const target of [doc, list]) {
        const down = new PointerEvent("pointerdown", { bubbles: true, cancelable: true });
        await act(async () => {
          target.dispatchEvent(down);
          await settle(20);
        });
        expect(down.defaultPrevented).toBe(true);
        expect(document.querySelector(".yaml-completions")).not.toBeNull();
        expect(document.activeElement).toBe(area);
        expect(area.selectionStart).toBe(2);
        expect(area.selectionEnd).toBe(5);
      }

      if (viewport.width === 1280) {
        await page.viewport(600, 480);
        await settle(80);
        const resizedPopup = popup.getBoundingClientRect();
        const resizedStage = stage.getBoundingClientRect();
        expect(resizedPopup.top).toBeGreaterThanOrEqual(resizedStage.top - 0.5);
        expect(resizedPopup.bottom).toBeLessThanOrEqual(resizedStage.bottom + 0.5);
        expect(resizedPopup.right).toBeLessThanOrEqual(resizedStage.right + 0.5);
        await page.viewport(1280, 480);
        await settle(80);
        assertPopupFits();
      }

      const options = [...list.querySelectorAll<HTMLLIElement>('[role="option"]')];
      expect(options.length).toBeGreaterThan(1);
      await act(async () => {
        list.scrollTop = list.scrollHeight;
        await settle(50);
      });
      const last = options[options.length - 1];
      const lastRect = last.getBoundingClientRect();
      const listRect = list.getBoundingClientRect();
      const stageRect = stage.getBoundingClientRect();
      expect(lastRect.top).toBeGreaterThanOrEqual(listRect.top - 0.5);
      expect(lastRect.bottom).toBeLessThanOrEqual(listRect.bottom + 0.5);
      expect(lastRect.bottom).toBeLessThanOrEqual(stageRect.bottom + 0.5);
      const hit = document.elementFromPoint(
        lastRect.left + lastRect.width / 2,
        lastRect.top + lastRect.height / 2,
      );
      expect(hit?.closest('[role="option"]')).toBe(last);
      await act(async () => {
        last.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));
        await settle(50);
      });
      expect(area.value).toBe(`${prefix}shell`);

      await setTextareaValue(area, prefix);
      await waitFor(() => document.querySelector(".yaml-completions") !== null);
      await settle(50);
      const activeList = document.querySelector<HTMLUListElement>(".yaml-completions-list")!;
      const scroller = document.querySelector<HTMLDivElement>(".yaml-scroll")!;
      const initialDocScroll = scroller.scrollTop;
      const press = async (key: string, init: KeyboardEventInit = {}) => {
        await act(async () => {
          area.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, ...init }));
          await settle(30);
        });
      };
      const optionCount = document.querySelectorAll('[role="option"]').length;
      for (let index = 0; index < optionCount; index++) {
        const active = document.querySelector<HTMLElement>(".yaml-completion-item.active")!;
        const activeRect = active.getBoundingClientRect();
        const currentListRect = activeList.getBoundingClientRect();
        const currentStageRect = stage.getBoundingClientRect();
        expect(activeRect.top).toBeGreaterThanOrEqual(currentListRect.top - 0.5);
        expect(activeRect.bottom).toBeLessThanOrEqual(currentListRect.bottom + 0.5);
        expect(activeRect.bottom).toBeLessThanOrEqual(currentStageRect.bottom + 0.5);
        const activeHit = document.elementFromPoint(
          activeRect.left + activeRect.width / 2,
          activeRect.top + activeRect.height / 2,
        );
        expect(activeHit?.closest(".yaml-completion-item")).toBe(active);
        if (index < optionCount - 1) await press("ArrowDown");
      }
      expect(scroller.scrollTop).toBe(initialDocScroll);
      await press("Enter");
      expect(area.value).toBe(`${prefix}shell`);

      const bottomYaml =
        'schemaVersion: "1"\nname: draft\n' +
        Array.from({ length: 22 }, (_, index) => `# filler line ${index + 1}`).join("\n") +
        "\nagent: ";
      await setTextareaValue(area, bottomYaml);
      await act(async () => {
        scroller.scrollTop = scroller.scrollHeight;
        area.focus();
        area.setSelectionRange(area.value.length, area.value.length);
        area.dispatchEvent(new Event("select", { bubbles: true }));
        await settle(80);
      });
      await press(" ", { code: "Space", ctrlKey: true });
      await waitFor(() => document.querySelector(".yaml-completions") !== null);
      await settle(50);
      const bottomPopup = document.querySelector<HTMLDivElement>(".yaml-completions")!;
      const bottomDoc = document.querySelector<HTMLDivElement>(".yaml-completions-doc")!;
      const caret = document.querySelector<HTMLDivElement>(".yaml-caret-origin")!;
      expect(bottomPopup.classList.contains("above")).toBe(true);
      const bottomPopupRect = bottomPopup.getBoundingClientRect();
      const bottomStageRect = stage.getBoundingClientRect();
      const bottomDocRect = bottomDoc.getBoundingClientRect();
      const caretRect = caret.getBoundingClientRect();
      expect(bottomPopupRect.bottom).toBeLessThanOrEqual(caretRect.top + 0.5);
      expect(bottomPopupRect.top).toBeGreaterThanOrEqual(bottomStageRect.top - 0.5);
      expect(bottomPopupRect.bottom).toBeLessThanOrEqual(bottomStageRect.bottom + 0.5);
      expect(bottomDocRect.top).toBeGreaterThanOrEqual(bottomStageRect.top - 0.5);
      expect(bottomDocRect.bottom).toBeLessThanOrEqual(bottomStageRect.bottom + 0.5);
      expect(bottomPopup.hasAttribute("style")).toBe(false);
    }
  }, 90_000);
});
