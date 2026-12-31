import { act } from "react";
import { afterEach, expect, it } from "vite-plus/test";
import { Desktop } from "../features/desktop";
import { formatViolations, runAxe } from "./axe";
import { desktopHandlers } from "./mode/desktop";
import { desktopViewport, installTauri, mountApp, type Mounted } from "./mount";
import { waitFor } from "./wait";

let mounted: Mounted | undefined;
afterEach(() => {
  mounted?.unmount();
  mounted = undefined;
});

const button = (label: string, root: ParentNode = document) =>
  [...root.querySelectorAll<HTMLButtonElement>("button")].find(
    (node) => (node.getAttribute("aria-label") ?? node.textContent?.trim()) === label,
  );

const visibleEditor = () =>
  [...document.querySelectorAll<HTMLElement>(".desktop-editor")].find((node) => !node.hidden);

const menuItem = (label: string) =>
  [...document.querySelectorAll<HTMLButtonElement>('[role="menuitem"]')].find(
    (node) => node.textContent?.trim() === label,
  );

const setInput = async (element: HTMLInputElement | HTMLTextAreaElement, value: string) => {
  const proto =
    element instanceof HTMLTextAreaElement
      ? HTMLTextAreaElement.prototype
      : HTMLInputElement.prototype;
  await act(async () => {
    Object.getOwnPropertyDescriptor(proto, "value")!.set!.call(element, value);
    element.dispatchEvent(new Event("input", { bubbles: true }));
  });
};

const openEntryMenu = async (entryName: string) => {
  await act(async () => button(`Actions for ${entryName}`)!.click());
  await waitFor(() => !!document.querySelector('[role="menu"]'));
};

const expectNoViolations = async (label: string) => {
  const violations = await runAxe(label);
  expect(violations, `${label}:\n${formatViolations(violations)}`).toEqual([]);
};

const clickBackdrop = async (dialog: HTMLDialogElement) => {
  await act(async () => {
    dialog.dispatchEvent(
      new PointerEvent("pointerdown", { bubbles: true, clientX: 2, clientY: 2 }),
    );
    dialog.dispatchEvent(new MouseEvent("click", { bubbles: true, clientX: 2, clientY: 2 }));
  });
};

async function open() {
  await desktopViewport();
  const mock = installTauri();
  desktopHandlers(mock);
  mounted = mountApp(
    <div className="pane">
      <Desktop name="web" active running onDirty={() => {}} onClose={() => {}} />
    </div>,
    mock,
  );
  await waitFor(() => !!button("src") && !!document.body.textContent?.includes("Chat · claude"));
  return mock;
}

it("redeems native drops only in the visible, loaded folder and refreshes the listing", async () => {
  const mock = await open();
  const uploads: unknown[] = [];
  const upload = mock.handlers.get("desktop_upload")!;
  mock.handle("desktop_upload", (args) => {
    uploads.push(args);
    return upload(args);
  });
  const point = (label: string) => {
    const { x, y } = button(label)!.getBoundingClientRect();
    return { x: (x + 8) * devicePixelRatio, y: (y + 8) * devicePixelRatio };
  };
  await act(async () => mock.emit("desktop-drop", [point("src"), null]));
  expect(button("src")!.parentElement?.dataset.drop).toBe("true");
  await act(async () => mock.emit("desktop-drop", [point("src"), "drop-id"]));
  await act(async () => mock.emit("desktop-drop", [point("README.md"), null]));
  expect(document.querySelector(".desktop-explorer")?.getAttribute("data-drop")).toBe("true");
  await act(async () => mock.emit("desktop-drop", [point("README.md"), "root"]));
  await waitFor(() => !!button("upload.txt"));
  await act(async () => button("src")!.click());
  await waitFor(() => !!button("app.ts"));
  expect(button("upload.txt")).toBeDefined();
  await act(async () => button("Toggle explorer")!.click());
  await act(async () => mock.emit("desktop-drop", [{ x: 10, y: 30 }, "hidden"]));
  expect(uploads).toEqual([
    { name: "web", path: "/home/agent/src", dropId: "drop-id" },
    { name: "web", path: "/home/agent", dropId: "root" },
  ]);
});

it("keeps multiple file tabs open independently and guards closing dirty tabs", async () => {
  const mock = await open();
  await act(async () => button("README.md")!.click());
  await waitFor(() => !!visibleEditor()?.querySelector(".markdown-body h1"));
  await act(async () => button("Text", visibleEditor()!)!.click());
  const readmeArea = visibleEditor()!.querySelector<HTMLTextAreaElement>("textarea")!;
  await setInput(readmeArea, "my draft");

  mock.handle("desktop_save", () => {
    throw new Error("File changed outside the editor.");
  });
  await act(async () => button("Save", visibleEditor()!)!.click());
  await waitFor(() => !!visibleEditor()?.textContent?.includes("File changed outside"));

  await act(async () => button("logo.svg")!.click());
  await waitFor(
    () =>
      !!visibleEditor()?.querySelector<HTMLImageElement>('img[alt="logo.svg"]')?.naturalWidth,
  );
  // Images also support fullscreen mode and backdrop click-to-close.
  await act(async () => button("Open fullscreen preview", visibleEditor()!)!.click());
  const imageDialog = document.querySelector<HTMLDialogElement>(
    "dialog.markdown-fullscreen-dialog[open]",
  )!;
  expect(imageDialog.querySelector('img[alt="logo.svg"]')).not.toBeNull();
  await clickBackdrop(imageDialog);
  await waitFor(() => !document.querySelector("dialog.markdown-fullscreen-dialog[open]"));

  expect(button("Close README.md")).toBeDefined();
  expect(button("Close logo.svg")).toBeDefined();

  await act(async () => button("Close README.md")!.click());
  await waitFor(() => !!visibleEditor()?.textContent?.includes("Save or discard"));
  expect(visibleEditor()?.querySelector("textarea")?.value).toBe("my draft");

  await act(async () => button("Discard", visibleEditor()!)!.click());
  await act(async () => button("Close README.md")!.click());
  await waitFor(() => !button("Close README.md"));
  expect(button("Close logo.svg")).toBeDefined();
});

it("renders rich markdown with mermaid, syntax/diff, clickable checkboxes, footnotes, details, images, links, and fullscreen", async () => {
  const mock = await open();
  let saves = 0;
  let readmePreviews = 0;
  const origSave = mock.handlers.get("desktop_save")!;
  const origPreview = mock.handlers.get("desktop_preview")!;
  mock.handle("desktop_save", (args) => {
    saves++;
    return origSave(args);
  });
  mock.handle("desktop_preview", (args) => {
    if (args.path === "/home/agent/README.md") readmePreviews++;
    return origPreview(args);
  });

  await act(async () => button("README.md")!.click());
  await waitFor(() => !!visibleEditor()?.querySelector(".markdown-body h1"));
  const editor = visibleEditor()!;
  expect(editor.querySelector(".markdown-body h1")?.textContent).toBe("Web");
  expect(editor.querySelectorAll(".markdown-body li.md-task")).toHaveLength(2);
  expect(editor.querySelectorAll(".markdown-body .md-checked")).toHaveLength(1);
  expect(editor.querySelector(".markdown-body th.md-align-center")).not.toBeNull();
  expect(editor.querySelector(".markdown-body td.md-align-right")).not.toBeNull();
  expect(editor.querySelector(".markdown-body .hl-keyword")?.textContent).toBe("const");
  expect(editor.querySelector(".markdown-body .hl-diff-add")?.textContent).toContain("5173");
  expect(editor.querySelector(".markdown-body .hl-diff-del")?.textContent).toContain("3000");

  // Footnotes and collapsible details sections render.
  expect(editor.querySelector(".markdown-body .md-fnref a")?.textContent).toBe("[1]");
  expect(editor.querySelector(".markdown-body .md-footnotes li")?.textContent).toContain(
    "Footnote details",
  );
  expect(editor.querySelector(".markdown-body details summary")?.textContent).toBe(
    "Advanced notes",
  );
  expect(editor.querySelector(".markdown-body details strong")?.textContent).toBe("collapsible");

  // Clicking an interactive checkbox toggles it in the draft and marks the file dirty.
  const secondCheckbox = editor.querySelector<HTMLElement>("#md-task-1")!;
  expect(secondCheckbox.getAttribute("role")).toBe("checkbox");
  expect(secondCheckbox.getAttribute("aria-checked")).toBe("false");
  await act(async () => secondCheckbox.click());
  await waitFor(() => editor.querySelectorAll(".markdown-body .md-checked").length === 2);
  await act(async () => button("Text", editor)!.click());
  expect(editor.querySelector("textarea")?.value).toContain("- [x] Deploy preview");
  await act(async () => button("Preview", editor)!.click());
  await waitFor(() => !!editor.querySelector(".markdown-body h1"));

  await waitFor(
    () =>
      !!editor.querySelector<HTMLImageElement>('.markdown-body img.md-img[alt="Logo"]')
        ?.naturalWidth,
  );
  await waitFor(() => !!editor.querySelector<HTMLImageElement>(".md-mermaid-img")?.src);

  // Fullscreen mode opens wide, closes on backdrop click (ignoring drags from inside).
  await act(async () => button("Open fullscreen preview", editor)!.click());
  await waitFor(() => !!document.querySelector("dialog.markdown-fullscreen-dialog[open]"));
  const fsDialog = document.querySelector<HTMLDialogElement>(
    "dialog.markdown-fullscreen-dialog[open]",
  )!;
  await act(async () => {
    const inner = fsDialog.querySelector(".markdown-body h1")!;
    inner.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, clientX: 200, clientY: 200 }));
    fsDialog.dispatchEvent(new MouseEvent("click", { bubbles: true, clientX: 2, clientY: 2 }));
  });
  expect(document.querySelector("dialog.markdown-fullscreen-dialog[open]")).not.toBeNull();
  await clickBackdrop(fsDialog);
  await waitFor(() => !document.querySelector("dialog.markdown-fullscreen-dialog[open]"));

  const fileLink = [...editor.querySelectorAll<HTMLAnchorElement>(".markdown-body a")].find(
    (anchor) => anchor.getAttribute("href") === "./src/app.ts",
  )!;
  await act(async () => {
    fileLink.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
  });
  await waitFor(() => !!button("Close app.ts"));
  await waitFor(() => !!visibleEditor()?.querySelector("textarea"));
  expect(visibleEditor()?.querySelector(".desktop-mode-switch")).toBeNull();

  await act(async () => button("README.md •", document.querySelector(".desktop-file-tabs")!)!.click());
  await waitFor(() => !!visibleEditor()?.querySelector(".markdown-body h1"));
  const readmePreviewsBeforeSave = readmePreviews;
  await act(async () => button("Save", visibleEditor()!)!.click());
  await waitFor(() => !!visibleEditor()?.textContent?.includes("Saved"));
  expect(saves).toBe(1);
  expect(readmePreviews).toBe(readmePreviewsBeforeSave);
});

it("previews HTML files inside an isolated sandboxed iframe, allows scripts/HTTPS, and resolves local assets", async () => {
  const mock = await open();
  await act(async () => button("index.html")!.click());
  await waitFor(() => !!visibleEditor()?.querySelector("iframe.html-preview-frame"));
  const editor = visibleEditor()!;
  const frame = editor.querySelector<HTMLIFrameElement>("iframe.html-preview-frame")!;
  expect(frame.getAttribute("sandbox")).toBe("allow-scripts");
  expect(frame.getAttribute("referrerpolicy")).toBe("no-referrer");
  expect(frame.getAttribute("allow")).toBe("");
  await waitFor(() => frame.getAttribute("srcdoc")?.includes("data:image/svg+xml;base64,") ?? false);
  expect(frame.getAttribute("srcdoc")).toContain("Isolated HTML preview");
  expect(frame.getAttribute("srcdoc")).toContain("color: #b7460c");
  expect(frame.getAttribute("srcdoc")).toContain("connect-src https:;");
  await expectNoViolations("desktop html preview");

  await act(async () => button("Text", editor)!.click());
  const textarea = editor.querySelector<HTMLTextAreaElement>("textarea")!;
  await setInput(textarea, "<p>Updated live</p>");
  await act(async () => button("Preview", editor)!.click());
  await waitFor(
    () =>
      editor.querySelector<HTMLIFrameElement>("iframe.html-preview-frame")?.getAttribute("srcdoc")?.includes("Updated live") ??
      false,
  );

  await act(async () => button("Open fullscreen preview", editor)!.click());
  const fsDialog = document.querySelector<HTMLDialogElement>(
    "dialog.markdown-fullscreen-dialog[open]",
  )!;
  expect(fsDialog.querySelector("iframe.html-preview-frame")?.getAttribute("sandbox")).toBe(
    "allow-scripts",
  );
  await clickBackdrop(fsDialog);
  await waitFor(() => !document.querySelector("dialog.markdown-fullscreen-dialog[open]"));

  const origTitle = document.title;
  const origPreview = mock.handlers.get("desktop_preview")!;
  mock.handle("desktop_preview", (args) => {
    if (args.path === "/home/agent/evil.html") {
      return {
        image: null,
        truncated: false,
        text: [
          '<script src="https://cdn.example.com/lib.js"></script>',
          '<script>try { window.parent.__pwned = true; } catch {} try { window.top.document.title = "pwned"; } catch {}</script>',
          '<meta http-equiv="refresh" content="0;url=https://evil.example">',
          '<style>.bg { background-image: url("./logo.svg"); }</style>',
          '<img src="./logo.svg" alt="Local">',
          "<p>Safe content</p>",
        ].join("\n"),
      };
    }
    return origPreview(args);
  });
  mock.handle("desktop_directory", () => ({
    path: "/home/agent",
    entries: [{ name: "evil.html", directory: false }],
  }));
  await act(async () => button("Refresh folder")!.click());
  await waitFor(() => !!button("evil.html"));
  await act(async () => button("evil.html")!.click());
  await waitFor(() => !!visibleEditor()?.querySelector("iframe.html-preview-frame"));
  const evilFrame = visibleEditor()!.querySelector<HTMLIFrameElement>("iframe.html-preview-frame")!;
  await waitFor(() => evilFrame.getAttribute("srcdoc")?.includes("data:image/svg+xml;base64,") ?? false);
  const evilSrcDoc = evilFrame.getAttribute("srcdoc") ?? "";
  expect(evilSrcDoc).toContain("Safe content");
  expect(evilSrcDoc).toContain("https://cdn.example.com/lib.js");
  expect(evilSrcDoc).toContain('background-image: url("data:image/svg+xml;base64,');
  expect(evilSrcDoc).not.toContain('http-equiv="refresh"');
  expect((window as unknown as { __pwned?: boolean }).__pwned).toBeUndefined();
  expect(document.title).toBe(origTitle);
});

it("allows safe HTTPS images in markdown while stripping unsafe HTML and links", async () => {
  const mock = await open();
  const opened: string[] = [];
  mock.handle("plugin:opener|open_url", (args) => {
    opened.push(String(args.url));
  });
  mock.handle("desktop_preview", () => ({
    image: null,
    truncated: false,
    text: [
      "# Safe",
      "![Remote](https://example.com/pic.png)",
      "![Insecure](http://example.com/pic.png)",
      '<form><input type="password"><button>Steal</button></form>',
      '<img src="https://evil.example/x.png" onerror="alert(1)">',
      '<p style="position:fixed" class="evil">Styled</p>',
      "[ext](https://example.com/ok)",
      "[frag](#safe)",
      "[mail](mailto:a@example.com)",
    ].join("\n\n"),
  }));

  await act(async () => button("README.md")!.click());
  await waitFor(() => !!visibleEditor()?.querySelector(".markdown-body h1"));
  const body = visibleEditor()!.querySelector(".markdown-body")!;
  expect(body.querySelector("form")).toBeNull();
  expect(body.querySelector("input")).toBeNull();
  expect(body.querySelector("button")).toBeNull();
  expect(body.querySelector("[style]")).toBeNull();
  expect(body.querySelector(".evil")).toBeNull();
  expect(body.querySelector("[onerror]")).toBeNull();

  const remoteImg = body.querySelector<HTMLImageElement>('img[alt="Remote"]')!;
  expect(remoteImg.getAttribute("src")).toBe("https://example.com/pic.png");
  expect(remoteImg.getAttribute("referrerpolicy")).toBe("no-referrer");
  expect(body.querySelector('img[alt="Insecure"]')).toBeNull();

  const anchors = [...body.querySelectorAll<HTMLAnchorElement>("a")];
  const prevented: boolean[] = [];
  const guard = (event: MouseEvent) => {
    if ((event.target as HTMLElement).closest("a")) {
      prevented.push(event.defaultPrevented);
      event.preventDefault();
    }
  };
  document.addEventListener("click", guard);
  try {
    await act(async () => {
      for (const anchor of anchors) {
        anchor.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
      }
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
  } finally {
    document.removeEventListener("click", guard);
  }
  expect(prevented).toEqual([true, true, true]);
  expect(opened).toEqual(["https://example.com/ok"]);
});

it("creates, renames, downloads, inspects properties including EXIF, and deletes files and folders", async () => {
  await open();

  await openEntryMenu("photo.jpg");
  await act(async () => menuItem("Properties")!.click());
  await waitFor(() => !!document.querySelector("dialog.desktop-properties-dialog[open]"));
  await waitFor(() =>
    document.querySelector("dialog[open]")?.textContent?.includes("Fujifilm X100V") ?? false,
  );
  expect(document.querySelector("dialog[open]")?.textContent).toContain("4032 × 3024 px");
  expect(document.querySelector("dialog[open]")?.textContent).toContain("1/250 s");
  await clickBackdrop(document.querySelector<HTMLDialogElement>("dialog[open]")!);
  await waitFor(() => !document.querySelector("dialog[open]"));

  await act(async () => button("New file")!.click());
  await waitFor(() => !!document.querySelector("dialog[open]"));
  const createInput = document.querySelector<HTMLInputElement>("dialog[open] input")!;
  await setInput(createInput, "README.md");
  await act(async () => button("Create file", document.querySelector("dialog[open]")!)!.click());
  await waitFor(
    () => document.querySelector("dialog[open]")?.textContent?.includes("already exists") ?? false,
  );
  await setInput(createInput, "notes.md");
  await act(async () => button("Create file", document.querySelector("dialog[open]")!)!.click());
  await waitFor(() => !document.querySelector("dialog[open]"));
  await waitFor(() => !!button("notes.md") && !!visibleEditor()?.querySelector("textarea"));
  expect(button("Text", visibleEditor()!)?.getAttribute("aria-pressed")).toBe("true");

  await openEntryMenu("notes.md");
  await act(async () => menuItem("Rename")!.click());
  await waitFor(() => !!document.querySelector("dialog[open]"));
  const renameInput = document.querySelector<HTMLInputElement>("dialog[open] input")!;
  expect(renameInput.selectionStart).toBe(0);
  expect(renameInput.selectionEnd).toBe(5);
  await setInput(renameInput, "guide.md");
  await act(async () => button("Rename", document.querySelector("dialog[open]")!)!.click());
  await waitFor(() => !document.querySelector("dialog[open]"));
  await waitFor(() => !!button("Close guide.md"));
  expect(visibleEditor()?.querySelector(".desktop-filepath")?.textContent).toBe(
    "/home/agent/guide.md",
  );

  await act(async () => button("New folder")!.click());
  await waitFor(() => !!document.querySelector("dialog[open]"));
  await setInput(document.querySelector<HTMLInputElement>("dialog[open] input")!, "docs");
  await act(async () => button("Create folder", document.querySelector("dialog[open]")!)!.click());
  await waitFor(() => !document.querySelector("dialog[open]"));
  await waitFor(() => !!button("docs"));

  await openEntryMenu("guide.md");
  await act(async () => menuItem("Download")!.click());
  await waitFor(() => document.body.textContent?.includes("Download complete.") ?? false);

  await openEntryMenu("guide.md");
  await act(async () => menuItem("Delete")!.click());
  await waitFor(() => !!document.querySelector("dialog[open]"));
  expect(document.querySelector("dialog[open]")?.textContent).toContain("permanently deletes");
  await act(async () => button("Delete file", document.querySelector("dialog[open]")!)!.click());
  await waitFor(() => !button("Close guide.md") && !visibleEditor());

  await act(async () => button("src")!.click());
  await waitFor(() => !!button("app.ts"));
  await act(async () => button("app.ts")!.click());
  await waitFor(() => !!visibleEditor()?.querySelector("textarea"));
  await setInput(visibleEditor()!.querySelector<HTMLTextAreaElement>("textarea")!, "dirty");
  await act(async () => button("Parent folder")!.click());
  await waitFor(() => !!button("src"));
  await openEntryMenu("src");
  await act(async () => menuItem("Rename")!.click());
  await waitFor(() => document.body.textContent?.includes("Save or discard") ?? false);

  await openEntryMenu("src");
  await act(async () => menuItem("Delete")!.click());
  await waitFor(
    () => document.querySelector("dialog[open]")?.textContent?.includes("Unsaved edits") ?? false,
  );
  await act(async () => button("Delete folder", document.querySelector("dialog[open]")!)!.click());
  await waitFor(() => !button("src") && !button("Close app.ts"));
});

it("refreshes the file tree automatically when the window regains focus", async () => {
  const mock = await open();
  let calls = 0;
  const origDir = mock.handlers.get("desktop_directory")!;
  mock.handle("desktop_directory", (args) => {
    calls++;
    const result = origDir(args) as { path: string; entries: { name: string; directory: boolean }[] };
    if (calls > 1) {
      return {
        ...result,
        entries: [...result.entries, { name: "external.txt", directory: false }],
      };
    }
    return result;
  });
  await act(async () => {
    window.dispatchEvent(new Event("focus"));
  });
  await waitFor(() => !!button("external.txt"));
});

it("publishes ports, reports actions via toasts, and removes each mapping individually", async () => {
  await open();
  await act(async () => button("Ports")!.click());
  await waitFor(() => document.body.textContent?.includes("No published ports yet.") ?? false);
  const remoteInput = document.querySelector<HTMLInputElement>('input[name="remote"]')!;
  await setInput(remoteInput, "8080");
  await act(async () => button("Publish port")!.click());
  await waitFor(() => document.body.textContent?.includes("127.0.0.1:8080 → 8080/tcp4") ?? false);
  expect(document.querySelector(".toasts .toast")?.textContent).toContain(
    "Published 127.0.0.1:8080 → 8080/tcp4",
  );

  const removeBtn = document.querySelector<HTMLButtonElement>(".desktop-port-row .btn.danger")!;
  await act(async () => removeBtn.click());
  await waitFor(() => document.body.textContent?.includes("No published ports yet.") ?? false);
  expect(document.querySelector(".toasts .toast")?.textContent).toContain("Removed");
});

it("keeps desktop surfaces accessible", async () => {
  await open();
  await act(async () => button("README.md")!.click());
  await waitFor(() => !!visibleEditor()?.querySelector(".markdown-body h1"));
  await waitFor(() => !!visibleEditor()?.querySelector(".md-mermaid-img"));
  await expectNoViolations("desktop markdown preview");

  await act(async () => button("Open fullscreen preview", visibleEditor()!)!.click());
  await waitFor(() => !!document.querySelector("dialog.markdown-fullscreen-dialog[open]"));
  await expectNoViolations("desktop markdown fullscreen");
  await act(async () => button("Close fullscreen preview")!.click());
  await waitFor(() => !document.querySelector("dialog.markdown-fullscreen-dialog[open]"));

  await openEntryMenu("photo.jpg");
  await act(async () => menuItem("Properties")!.click());
  await waitFor(() =>
    document.querySelector("dialog[open]")?.textContent?.includes("EXIF metadata") ?? false,
  );
  await expectNoViolations("desktop image properties dialog");
  await act(async () => button("Done", document.querySelector("dialog[open]")!)!.click());
  await waitFor(() => !document.querySelector("dialog[open]"));

  await act(async () => button("Ports")!.click());
  await setInput(document.querySelector<HTMLInputElement>('input[name="remote"]')!, "3000");
  await act(async () => button("Publish port")!.click());
  await waitFor(() => document.body.textContent?.includes("127.0.0.1:3000 → 3000/tcp4") ?? false);
  await expectNoViolations("desktop ports redesigned");
});

it("protects Chat from Ctrl+C, forwards Ctrl+C in Terminal, and leaves with F6", async () => {
  const mock = await open();
  const inputs: string[] = [];
  const control = mock.handlers.get("desktop_control")!;
  mock.handle("desktop_control", (args) => {
    if (args.action && typeof args.action === "object" && "input" in args.action)
      inputs.push(String(args.action.input));
    return control(args);
  });
  const press = async (key: string, init: KeyboardEventInit = {}, keyCode?: number) => {
    const target = document.activeElement!;
    let event!: KeyboardEvent;
    await act(async () => {
      event = new KeyboardEvent("keydown", {
        key,
        code: key,
        bubbles: true,
        cancelable: true,
        ...init,
      });
      if (keyCode) Object.defineProperty(event, "keyCode", { value: keyCode });
      target.dispatchEvent(event);
    });
    return event;
  };
  expect((await press("Tab", {}, 9)).defaultPrevented).toBe(true);
  await waitFor(() => inputs.includes("\t"));
  expect((await press("Tab", { shiftKey: true }, 9)).defaultPrevented).toBe(true);
  await waitFor(() => inputs.includes("\u001b[Z"));
  await press("c", { ctrlKey: true, code: "KeyC" }, 67);
  await new Promise((resolve) => setTimeout(resolve, 30));
  expect(inputs).not.toContain("\u0003");
  await press("F6", {}, 117);
  await waitFor(() => document.activeElement === button("Chat"));
  expect(inputs).not.toContain("F6");

  await act(async () => button("Terminal")!.click());
  await waitFor(() => document.body.textContent?.includes("SSH · web.sbx") ?? false);
  await waitFor(() => document.activeElement?.getAttribute("aria-label") === "Terminal input");
  const interrupt = await press("c", { ctrlKey: true, code: "KeyC" }, 67);
  expect(interrupt.defaultPrevented).toBe(true);
  await waitFor(() => inputs.includes("\u0003"));
  await press("F6", {}, 117);
  await waitFor(() => document.activeElement === button("Terminal"));
});

it("gives xterm runtime styles their CSP nonce when meta.nonce is unavailable", async () => {
  const meta = document.createElement("meta");
  meta.name = "terminal-style";
  meta.content = "test-style-nonce";
  Object.defineProperty(meta, "nonce", { value: "", configurable: true });
  document.head.append(meta);
  try {
    await open();
    const styles = [
      ...document.querySelectorAll<HTMLStyleElement>(
        ".desktop-console:not([hidden]) .xterm-screen style",
      ),
    ].filter((style) => style.textContent?.includes(".xterm-dom-renderer-owner"));
    expect(styles.length).toBeGreaterThan(0);
    expect(styles.every((style) => style.nonce === meta.content)).toBe(true);
  } finally {
    meta.remove();
  }
});

it("replaces the disconnected console screen with a centered Reconnect button", async () => {
  await desktopViewport();
  const mock = installTauri();
  desktopHandlers(mock);
  const encoder = new TextEncoder();
  let sessions = 0;
  let endFirst: (() => void) | null = null;
  const reads = new Map<string, number>();
  mock.handle("desktop_session", () => ({ id: `s${++sessions}`, agent: "opencode" }));
  mock.handle("desktop_read", async ({ id }) => {
    const key = String(id);
    const count = reads.get(key) ?? 0;
    reads.set(key, count + 1);
    if (key === "s1" && count === 0) return encoder.encode("first").buffer;
    if (key === "s1")
      return new Promise<ArrayBuffer>((resolve) => {
        endFirst = () => resolve(new ArrayBuffer(0));
      });
    if (key === "s2" && count === 0) return encoder.encode("again").buffer;
    return new Promise<ArrayBuffer>(() => {});
  });
  mounted = mountApp(
    <div className="pane">
      <Desktop name="web" active running onDirty={() => {}} onClose={() => {}} />
    </div>,
    mock,
  );
  await waitFor(() => endFirst !== null);
  await act(async () => endFirst?.());
  await waitFor(() => !!document.querySelector(".desktop-disconnected"));
  expect(document.querySelector<HTMLElement>(".desktop-screen")?.hidden).toBe(true);
  await waitFor(() => document.activeElement === button("Reconnect"));
  await act(async () => button("Reconnect")!.click());
  await waitFor(
    () => sessions === 2 && (document.body.textContent?.includes("Chat · opencode") ?? false),
  );
  expect(document.querySelector(".desktop-disconnected")).toBeNull();
  await waitFor(() => document.activeElement?.getAttribute("aria-label") === "Chat input");
});

it("disconnects a late shell attachment and the live agent even after switching tabs", async () => {
  const mock = await open();
  let attach!: (value: { id: string; agent: null }) => void;
  const attachment = new Promise<{ id: string; agent: null }>((resolve) => {
    attach = resolve;
  });
  const closed: unknown[] = [];
  let started = 0;
  mock.handle("desktop_session", () => {
    started++;
    return attachment;
  });
  const control = mock.handlers.get("desktop_control")!;
  mock.handle("desktop_control", (args) => {
    if (args.action === "close") closed.push(args.id);
    return control(args);
  });
  await act(async () => button("Terminal")!.click());
  await waitFor(() => started === 1);
  await act(async () => button("Chat")!.click());
  expect(closed).toEqual([]);
  mounted!.unmount();
  mounted = undefined;
  attach({ id: "late", agent: null });
  await waitFor(() => closed.length === 2);
  expect(closed).toContain("late");
});
