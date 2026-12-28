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

it("keeps a conflicting draft until the user discards it and then opens the image", async () => {
  const mock = await open();
  const area = () => document.querySelector<HTMLTextAreaElement>(".desktop-editor textarea");
  await act(async () => button("README.md")!.click());
  await waitFor(() => !!document.querySelector(".markdown-body h1"));
  await act(async () => button("Text")!.click());
  await waitFor(() => !!area());
  await setInput(area()!, "my draft");
  mock.handle("desktop_save", () => {
    throw new Error("File changed outside the editor.");
  });
  await act(async () => button("Save")!.click());
  await waitFor(() => !!document.body.textContent?.includes("File changed outside"));
  await act(async () => button("Chat")!.click());
  await act(async () => button("logo.svg")!.click());
  expect(document.body.textContent).toContain("Save or discard");
  expect(area()?.value).toBe("my draft");
  await act(async () => button("Discard")!.click());
  await act(async () => button("logo.svg")!.click());
  await waitFor(
    () =>
      !!document.querySelector<HTMLImageElement>('.desktop-editor img[alt="logo.svg"]')
        ?.naturalWidth,
  );
  expect(area()).toBeNull();
});

it("renders markdown previews, switches cleanly with text mode, and previews drafts live", async () => {
  const mock = await open();
  let saves = 0;
  let previews = 0;
  const origSave = mock.handlers.get("desktop_save")!;
  const origPreview = mock.handlers.get("desktop_preview")!;
  mock.handle("desktop_save", (args) => {
    saves++;
    return origSave(args);
  });
  mock.handle("desktop_preview", (args) => {
    previews++;
    return origPreview(args);
  });

  await act(async () => button("README.md")!.click());
  await waitFor(() => !!document.querySelector(".markdown-body h1"));
  expect(document.querySelector(".markdown-body h1")?.textContent).toBe("Web");
  expect(document.querySelectorAll(".markdown-body ul li")).toHaveLength(2);
  expect(document.querySelector(".markdown-body pre code")?.textContent).toContain("pnpm dev");
  expect(button("Preview")?.getAttribute("aria-pressed")).toBe("true");
  expect(button("Text")?.getAttribute("aria-pressed")).toBe("false");
  const previewsBeforeEdit = previews;

  await act(async () => button("Text")!.click());
  const area = document.querySelector<HTMLTextAreaElement>(".desktop-editor textarea")!;
  await setInput(area, "# Updated\n\nLive **draft**.");
  await act(async () => button("Preview")!.click());
  await waitFor(() => document.querySelector(".markdown-body h1")?.textContent === "Updated");
  expect(document.querySelector(".markdown-body strong")?.textContent).toBe("draft");

  await act(async () => button("Save")!.click());
  await waitFor(() => !!document.body.textContent?.includes("Saved"));
  expect(saves).toBe(1);
  // Saving updates local state and cache without triggering a redundant SSH reread.
  expect(previews).toBe(previewsBeforeEdit);

  await act(async () => button("src")!.click());
  await waitFor(() => !!button("app.ts"));
  await act(async () => button("app.ts")!.click());
  await waitFor(() => !!document.querySelector(".desktop-editor textarea"));
  expect(document.querySelector(".desktop-mode-switch")).toBeNull();
});

it("sanitizes rendered markdown and intercepts unsafe links", async () => {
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
      '<form><input type="password"><button>Steal</button></form>',
      '<img src="https://evil.example/x.png" onerror="alert(1)">',
      '<p style="position:fixed">Styled</p>',
      "[ext](https://example.com/ok)",
      "[rel](/local)",
      "[frag](#top)",
      "[mail](mailto:a@example.com)",
    ].join("\n\n"),
  }));

  await act(async () => button("README.md")!.click());
  await waitFor(() => !!document.querySelector(".markdown-body h1"));
  const body = document.querySelector(".markdown-body")!;
  expect(body.querySelector("form")).toBeNull();
  expect(body.querySelector("input")).toBeNull();
  expect(body.querySelector("button")).toBeNull();
  expect(body.querySelector("img")).toBeNull();
  expect(body.querySelector("[style]")).toBeNull();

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
  expect(prevented).toEqual([true, true, true, true]);
  expect(opened).toEqual(["https://example.com/ok"]);
});

it("creates, renames, downloads, and deletes files and folders from Explorer", async () => {
  await open();

  // Create a new file and verify it opens in Text mode.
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
  await waitFor(() => !!button("notes.md") && !!document.querySelector(".desktop-editor textarea"));
  expect(button("Text")?.getAttribute("aria-pressed")).toBe("true");

  // Rename the open file and verify the preview header updates.
  await openEntryMenu("notes.md");
  await act(async () => menuItem("Rename")!.click());
  await waitFor(() => !!document.querySelector("dialog[open]"));
  const renameInput = document.querySelector<HTMLInputElement>("dialog[open] input")!;
  expect(renameInput.selectionStart).toBe(0);
  expect(renameInput.selectionEnd).toBe(5);
  await setInput(renameInput, "guide.md");
  await act(async () => button("Rename", document.querySelector("dialog[open]")!)!.click());
  await waitFor(() => !document.querySelector("dialog[open]"));
  await waitFor(() => !!button("guide.md"));
  expect(document.querySelector(".desktop-filepath")?.textContent).toBe("/home/agent/guide.md");

  // Create a folder.
  await act(async () => button("New folder")!.click());
  await waitFor(() => !!document.querySelector("dialog[open]"));
  await setInput(document.querySelector<HTMLInputElement>("dialog[open] input")!, "docs");
  await act(async () => button("Create folder", document.querySelector("dialog[open]")!)!.click());
  await waitFor(() => !document.querySelector("dialog[open]"));
  await waitFor(() => !!button("docs"));

  // Download via row action menu.
  await openEntryMenu("guide.md");
  await act(async () => menuItem("Download")!.click());
  await waitFor(() => document.body.textContent?.includes("Download complete.") ?? false);

  // Delete the open file after confirmation; preview closes.
  await openEntryMenu("guide.md");
  await act(async () => menuItem("Delete")!.click());
  await waitFor(() => !!document.querySelector("dialog[open]"));
  expect(document.querySelector("dialog[open]")?.textContent).toContain("permanently deletes");
  await act(async () => button("Delete file", document.querySelector("dialog[open]")!)!.click());
  await waitFor(() => !button("guide.md") && !document.querySelector(".desktop-editor"));

  // Open src/app.ts, edit it, and verify renaming src is guarded by unsaved changes.
  await act(async () => button("src")!.click());
  await waitFor(() => !!button("app.ts"));
  await act(async () => button("app.ts")!.click());
  await waitFor(() => !!document.querySelector(".desktop-editor textarea"));
  await setInput(document.querySelector<HTMLTextAreaElement>(".desktop-editor textarea")!, "dirty");
  await act(async () => button("Parent folder")!.click());
  await waitFor(() => !!button("src"));
  await openEntryMenu("src");
  await act(async () => menuItem("Rename")!.click());
  await waitFor(() => document.body.textContent?.includes("Save or discard") ?? false);

  // Deleting src warns about unsaved edits and closes the nested open file on confirm.
  await openEntryMenu("src");
  await act(async () => menuItem("Delete")!.click());
  await waitFor(
    () => document.querySelector("dialog[open]")?.textContent?.includes("Unsaved edits") ?? false,
  );
  await act(async () => button("Delete folder", document.querySelector("dialog[open]")!)!.click());
  await waitFor(() => !button("src") && !document.querySelector(".desktop-editor"));
});

it("keeps desktop surfaces accessible", async () => {
  await open();
  await act(async () => button("README.md")!.click());
  await waitFor(() => !!document.querySelector(".markdown-body h1"));
  await expectNoViolations("desktop markdown preview");

  await act(async () => button("Text")!.click());
  await waitFor(() => !!document.querySelector(".desktop-editor textarea"));
  await expectNoViolations("desktop markdown text mode");

  await openEntryMenu("README.md");
  await expectNoViolations("desktop row action menu");

  await act(async () => menuItem("Delete")!.click());
  await waitFor(() => !!document.querySelector("dialog[open]"));
  await expectNoViolations("desktop delete dialog");
  await act(async () => button("Cancel", document.querySelector("dialog[open]")!)!.click());
  await waitFor(() => !document.querySelector("dialog[open]"));

  await act(async () => button("Ports")!.click());
  await waitFor(() => document.body.textContent?.includes("Publish a port"));
  await expectNoViolations("desktop ports");
});

it("forwards TUI keys, sends Ctrl+C directly and leaves a console with F6", async () => {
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

it("focuses Reconnect after the agent exits and returns focus to a new session", async () => {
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
  await waitFor(() => document.body.textContent?.includes("Session ended.") ?? false);
  await waitFor(() => document.activeElement === button("Reconnect"));
  await act(async () => button("Reconnect")!.click());
  await waitFor(
    () => sessions === 2 && (document.body.textContent?.includes("Chat · opencode") ?? false),
  );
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
