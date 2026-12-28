import { StrictMode, act } from "react";
import { afterEach, beforeAll, describe, expect, it } from "vite-plus/test";
import App from "../App";
import { Desktop } from "../features/desktop";
import { Ports } from "../features/desktop/Ports";
import { desktopHandlers } from "./mode/desktop";
import { sandboxHandlers } from "./mode/sandboxes";
import { desktopViewport, installTauri, mountApp, type Mounted } from "./mount";
import { settle, waitFor } from "./wait";

let mounted: Mounted | undefined;

beforeAll(async () => {
  await desktopViewport();
});

afterEach(() => {
  mounted?.unmount();
  mounted = undefined;
  localStorage.clear();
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

async function openDesktop(setup?: (mock: ReturnType<typeof installTauri>) => void) {
  const mock = installTauri();
  desktopHandlers(mock);
  setup?.(mock);
  mounted = mountApp(
    <div className="pane">
      <Desktop name="web" active running onDirty={() => {}} onClose={() => {}} />
    </div>,
    mock,
  );
  await waitFor(() => !!button("src") && !!document.body.textContent?.includes("Chat · claude"));
  return mock;
}

const previewText = (mock: ReturnType<typeof installTauri>, path: string, text: string) => {
  const original = mock.handlers.get("desktop_preview")!;
  mock.handle("desktop_preview", (args) => {
    if (String(args.path) === path) return { text, image: null, truncated: false };
    return original(args);
  });
};

describe("desktop regressions", () => {
  it("toggling a CRLF checkbox back to the original clears the draft", async () => {
    const mock = installTauri();
    desktopHandlers(mock);
    previewText(mock, "/home/agent/README.md", "- [ ] one\r\n- [ ] two");
    mounted = mountApp(
      <div className="pane">
        <Desktop name="web" active running onDirty={() => {}} onClose={() => {}} />
      </div>,
      mock,
    );
    await waitFor(() => !!button("src"));
    await act(async () => button("README.md")!.click());
    await waitFor(() => !!visibleEditor()?.querySelector(".markdown-body .md-check"));
    const editor = visibleEditor()!;
    const first = editor.querySelector<HTMLElement>("#md-task-0")!;
    await act(async () => first.click());
    await waitFor(() => editor.querySelectorAll(".markdown-body .md-checked").length === 1);
    expect(button("Save", editor)?.disabled).toBe(false);
    await act(async () =>
      editor.querySelector<HTMLElement>("#md-task-0")!.click(),
    );
    await waitFor(() => editor.querySelectorAll(".markdown-body .md-checked").length === 0);
    // Expected: returning to the original content clears the draft/dirty state.
    expect(button("Discard", editor)).toBeUndefined();
    expect(button("Save", editor)?.disabled).toBe(true);
    expect(document.querySelector(".desktop-file-tabs")?.textContent).not.toContain("•");
  });

  it("saving a CR-only file preserves CR line endings", async () => {
    const saved: { original: string; text: string }[] = [];
    await openDesktop((m) => {
      previewText(m, "/home/agent/README.md", "line1\rline2");
      m.handle("desktop_save", ({ original, text }) => {
        saved.push({ original: String(original), text: String(text) });
      });
    });
    await act(async () => button("README.md")!.click());
    await waitFor(() => !!visibleEditor()?.querySelector(".markdown-body"));
    await act(async () => button("Text", visibleEditor()!)!.click());
    const area = visibleEditor()!.querySelector<HTMLTextAreaElement>("textarea")!;
    await setInput(area, "changed\nline2");
    await act(async () => button("Save", visibleEditor()!)!.click());
    await waitFor(() => saved.length === 1);
    expect(saved[0].original).toBe("line1\rline2");
    // Expected: preserve the file's CR newline style like the CRLF branch does.
    expect(saved[0].text).toBe("changed\rline2");
  });

  it("toggles tasks in a CR-only markdown file", async () => {
    await openDesktop((m) => {
      previewText(m, "/home/agent/README.md", "- [ ] one\r- [ ] two");
    });
    await act(async () => button("README.md")!.click());
    await waitFor(() => !!visibleEditor()?.querySelector(".markdown-body .md-check"));
    const editor = visibleEditor()!;
    const boxes = [...editor.querySelectorAll<HTMLElement>(".md-check")];
    expect(boxes).toHaveLength(2);
    await act(async () => boxes[1].click());
    await settle(80);
    expect(editor.querySelector("#md-task-1")?.getAttribute("aria-checked")).toBe("true");
  });

  it("Ctrl+S in the fullscreen preview saves once", async () => {
    let fileText = "- [ ] one\n- [ ] two";
    const saved: { original: string; text: string }[] = [];
    await openDesktop((m) => {
      previewText(m, "/home/agent/README.md", fileText);
      m.handle("desktop_save", async ({ original, text }) => {
        saved.push({ original: String(original), text: String(text) });
        await Promise.resolve();
        if (String(original) !== fileText) throw new Error("File changed outside the editor.");
        fileText = String(text);
      });
    });
    await act(async () => button("README.md")!.click());
    await waitFor(() => !!visibleEditor()?.querySelector(".markdown-body .md-check"));
    const editor = visibleEditor()!;
    await act(async () => editor.querySelector<HTMLElement>("#md-task-0")!.click());
    await waitFor(() => editor.querySelectorAll(".markdown-body .md-checked").length === 1);
    await act(async () => button("Open fullscreen preview", editor)!.click());
    await waitFor(() => !!document.querySelector("dialog.markdown-fullscreen-dialog[open]"));
    const dialog = document.querySelector<HTMLDialogElement>(
      "dialog.markdown-fullscreen-dialog[open]",
    )!;
    await act(async () => {
      dialog.dispatchEvent(
        new KeyboardEvent("keydown", { key: "s", ctrlKey: true, bubbles: true, cancelable: true }),
      );
    });
    await waitFor(() => saved.length >= 1);
    await settle(100);
    expect(saved).toHaveLength(1);
    expect(dialog.textContent).not.toContain("File changed outside");
  });

  it("keeps task edits made while a slow save is in flight", async () => {
    let releaseSave!: () => void;
    let saveCalls = 0;
    const saved: string[] = [];
    await openDesktop((m) => {
      previewText(m, "/home/agent/README.md", "- [ ] one\n- [ ] two");
      m.handle("desktop_save", async ({ text }) => {
        saveCalls += 1;
        saved.push(String(text));
        if (saveCalls === 1) {
          await new Promise<void>((resolve) => {
            releaseSave = resolve;
          });
        }
      });
    });
    await act(async () => button("README.md")!.click());
    await waitFor(() => !!visibleEditor()?.querySelector(".markdown-body .md-check"));
    const editor = visibleEditor()!;
    await act(async () => editor.querySelector<HTMLElement>("#md-task-0")!.click());
    await waitFor(() => editor.querySelectorAll(".markdown-body .md-checked").length === 1);
    await act(async () => button("Save", editor)!.click());
    await waitFor(() => saveCalls === 1 && typeof releaseSave === "function");
    await act(async () => editor.querySelector<HTMLElement>("#md-task-1")!.click());
    await waitFor(() => editor.querySelectorAll(".markdown-body .md-checked").length === 2);
    await act(async () => releaseSave());
    await settle(60);
    expect(editor.querySelectorAll(".markdown-body .md-checked").length).toBe(2);
    expect(button("Discard", editor)).toBeDefined();
    expect(button("Save", editor)?.disabled).toBe(false);
    await act(async () => button("Save", editor)!.click());
    await waitFor(() => saveCalls === 2);
    expect(saved[0]).toBe("- [x] one\n- [ ] two");
    expect(saved[1]).toBe("- [x] one\n- [x] two");
  });

  it("ExplorerDialog rejects C1 control characters", async () => {
    await openDesktop();
    await act(async () => button("New file")!.click());
    await waitFor(() => !!document.querySelector("dialog[open]"));
    const dialog = document.querySelector<HTMLDialogElement>("dialog[open]")!;
    const input = dialog.querySelector<HTMLInputElement>("input")!;
    await setInput(input, "bad\u0085name");
    const create = button("Create file", dialog)!;
    // Expected: frontend validation matches Rust char::is_control (C1 range is rejected).
    expect(create.disabled).toBe(true);
    expect(dialog.textContent).toContain("control characters");
  });

  it("ExplorerDialog rejects lone surrogates", async () => {
    await openDesktop();
    await act(async () => button("New file")!.click());
    await waitFor(() => !!document.querySelector("dialog[open]"));
    const dialog = document.querySelector<HTMLDialogElement>("dialog[open]")!;
    const input = dialog.querySelector<HTMLInputElement>("input")!;
    await setInput(input, "bad\uD800name");
    expect(button("Create file", dialog)?.disabled).toBe(true);
  });

  it("Ports refresh failure keeps the last known mapping list", async () => {
    const mock = installTauri();
    desktopHandlers(mock);
    let calls = 0;
    mock.handle("desktop_ports", () => {
      calls += 1;
      if (calls === 1) {
        return [
          {
            host_ip: "127.0.0.1",
            host_port: 3000,
            sandbox_port: 8080,
            protocol: "tcp4",
            active: true,
            state: "active",
          },
        ];
      }
      throw new Error("daemon hiccup");
    });
    mounted = mountApp(<Ports name="web" hidden={false} />, mock);
    await waitFor(() => !!document.querySelector(".desktop-port-row"));
    await act(async () => button("Refresh ports")!.click());
    await waitFor(() => !!document.querySelector(".banner.error"));
    // Expected: keep the previously loaded rows while reporting the failed refresh.
    expect(document.querySelector(".desktop-port-row")).not.toBeNull();
  });

  it("keyboard task toggling keeps focus on the checkbox", async () => {
    await openDesktop((m) => {
      previewText(m, "/home/agent/README.md", "- [ ] one\n- [ ] two");
    });
    await act(async () => button("README.md")!.click());
    await waitFor(() => !!visibleEditor()?.querySelector(".markdown-body .md-check"));
    const checkbox = visibleEditor()!.querySelector<HTMLElement>("#md-task-0")!;
    await act(async () => checkbox.focus());
    expect(document.activeElement).toBe(checkbox);
    await act(async () => {
      checkbox.dispatchEvent(
        new KeyboardEvent("keydown", { key: " ", bubbles: true, cancelable: true }),
      );
    });
    await waitFor(
      () => visibleEditor()!.querySelectorAll(".markdown-body .md-checked").length === 1,
    );
    // Expected: focus stays on the toggled checkbox so keyboard users can keep toggling.
    expect(document.activeElement?.id).toBe("md-task-0");
  });
});

describe("targeted coverage (currently passing behavior)", () => {
  it("pauses Explorer auto-refresh while the address input is being edited", async () => {
    const mock = installTauri();
    desktopHandlers(mock);
    let calls = 0;
    const original = mock.handlers.get("desktop_directory")!;
    mock.handle("desktop_directory", (args) => {
      calls += 1;
      return original(args);
    });
    mounted = mountApp(
      <div className="pane">
        <Desktop name="web" active running onDirty={() => {}} onClose={() => {}} />
      </div>,
      mock,
    );
    await waitFor(() => !!button("src"));
    const before = calls;
    const address = document.querySelector<HTMLInputElement>('input[aria-label="Sandbox folder"]')!;
    await setInput(address, "/home/agent/src");
    await act(async () => window.dispatchEvent(new Event("focus")));
    await settle(80);
    expect(calls).toBe(before);
    expect(button("New file")?.disabled).toBe(true);
  });

  it("middle-click closes clean tabs and guards dirty tabs", async () => {
    await openDesktop();
    await act(async () => button("README.md")!.click());
    await waitFor(() => !!visibleEditor()?.querySelector(".markdown-body h1"));
    const tab = document.querySelector<HTMLElement>(".desktop-file-tab")!;
    await act(async () => {
      tab.dispatchEvent(new MouseEvent("auxclick", { button: 1, bubbles: true, cancelable: true }));
    });
    await waitFor(() => !button("Close README.md"));
    await act(async () => button("README.md")!.click());
    await waitFor(() => !!visibleEditor()?.querySelector(".markdown-body h1"));
    await act(async () => button("Text", visibleEditor()!)!.click());
    await setInput(visibleEditor()!.querySelector<HTMLTextAreaElement>("textarea")!, "draft");
    const dirtyTab = document.querySelector<HTMLElement>(".desktop-file-tab")!;
    await act(async () => {
      dirtyTab.dispatchEvent(
        new MouseEvent("auxclick", { button: 1, bubbles: true, cancelable: true }),
      );
    });
    await waitFor(() => !!visibleEditor()?.textContent?.includes("Save or discard"));
    expect(button("Close README.md")).toBeDefined();
    expect(visibleEditor()?.querySelector("textarea")?.value).toBe("draft");
  });

  it("handles port input edge values without publishing invalid ports", async () => {
    const mock = installTauri();
    desktopHandlers(mock);
    const bindings: unknown[] = [];
    const original = mock.handlers.get("desktop_ports")!;
    mock.handle("desktop_ports", (args) => {
      if (args.binding) bindings.push(args.binding);
      return original(args);
    });
    mounted = mountApp(<Ports name="web" hidden={false} />, mock);
    await waitFor(() => !!document.body.textContent?.includes("No published ports yet."));
    const remote = document.querySelector<HTMLInputElement>('input[name="remote"]')!;
    const host = document.querySelector<HTMLInputElement>('input[name="host"]')!;
    for (const value of ["0", "65536", "-1", "8080.5", "", "   ", "1e9", "0x10", "999999999999"]) {
      await setInput(remote, value);
      await act(async () => button("Publish port")!.click());
      await settle(20);
    }
    expect(bindings).toEqual([]);
    // Browser number-input sanitization turns leading/trailing spaces and 0x prefixes into "".
    await setInput(remote, " 8080 ");
    expect(remote.value).toBe("");
    await setInput(host, " 3000 ");
    expect(host.value).toBe("");
    await setInput(remote, "8080");
    await setInput(host, "3000");
    await act(async () => button("Publish port")!.click());
    await waitFor(() => bindings.length === 1);
    const binding = bindings[0] as { host?: number; remote?: number; host_ip?: string; protocol?: string; publish?: boolean };
    expect(binding).toMatchObject({ host: 3000, remote: 8080, host_ip: "127.0.0.1", protocol: "tcp4", publish: true });
    expect(document.body.textContent).toContain("127.0.0.1:3000 → 8080/tcp4");
  });

  it("remaps open tabs after renaming a clean folder and closes them after delete", async () => {
    await openDesktop();
    await act(async () => button("src")!.click());
    await waitFor(() => !!button("app.ts"));
    await act(async () => button("app.ts")!.click());
    await waitFor(() => !!visibleEditor()?.querySelector("textarea"));
    await act(async () => button("Parent folder")!.click());
    await waitFor(() => !!button("src"));
    await openEntryMenu("src");
    await act(async () => menuItem("Rename")!.click());
    await waitFor(() => !!document.querySelector("dialog[open]"));
    const dialog = document.querySelector<HTMLDialogElement>("dialog[open]")!;
    await setInput(dialog.querySelector<HTMLInputElement>("input")!, "source");
    await act(async () => button("Rename", dialog)!.click());
    await waitFor(() => !document.querySelector("dialog[open]"));
    await waitFor(() => !!button("Close app.ts"));
    expect(visibleEditor()?.querySelector(".desktop-filepath")?.textContent).toBe(
      "/home/agent/source/app.ts",
    );
    await waitFor(() => document.activeElement === button("New file"));
    await openEntryMenu("source");
    await act(async () => menuItem("Delete")!.click());
    await waitFor(() => !!document.querySelector("dialog[open]"));
    await act(async () => button("Delete folder", document.querySelector("dialog[open]")!)!.click());
    await waitFor(() => !button("Close app.ts") && !button("source"));
  });

  it("restores focus to the fullscreen trigger after closing fullscreen", async () => {
    await openDesktop();
    await act(async () => button("README.md")!.click());
    await waitFor(() => !!visibleEditor()?.querySelector(".markdown-body h1"));
    const editor = visibleEditor()!;
    await act(async () => button("Open fullscreen preview", editor)!.click());
    await waitFor(() => !!document.querySelector("dialog.markdown-fullscreen-dialog[open]"));
    await act(async () => button("Close fullscreen preview")!.click());
    await waitFor(() => !document.querySelector("dialog.markdown-fullscreen-dialog[open]"));
    await waitFor(() => document.activeElement === button("Open fullscreen preview", editor));
  });

  it("pauses Explorer auto-refresh while a dialog is open and locks busy Explorer dialogs", async () => {
    const mock = installTauri();
    desktopHandlers(mock);
    let dirCalls = 0;
    let createCalls = 0;
    let resolveCreate!: (value: string) => void;
    const originalDir = mock.handlers.get("desktop_directory")!;
    mock.handle("desktop_directory", (args) => {
      dirCalls += 1;
      return originalDir(args);
    });
    mock.handle("desktop_create", () => {
      createCalls += 1;
      return new Promise<string>((resolve) => {
        resolveCreate = resolve;
      });
    });
    mounted = mountApp(
      <div className="pane">
        <Desktop name="web" active running onDirty={() => {}} onClose={() => {}} />
      </div>,
      mock,
    );
    await waitFor(() => !!button("src"));
    await act(async () => button("New file")!.click());
    await waitFor(() => !!document.querySelector("dialog[open]"));
    const dialog = document.querySelector<HTMLDialogElement>("dialog[open]")!;
    const before = dirCalls;
    await act(async () => window.dispatchEvent(new Event("focus")));
    await settle(80);
    expect(dirCalls).toBe(before);
    await setInput(dialog.querySelector<HTMLInputElement>("input")!, "locked.txt");
    await act(async () => button("Create file", dialog)!.click());
    await waitFor(() => dialog.querySelector("[aria-busy='true']") !== null);
    await act(async () => {
      dialog.querySelector("form")!.dispatchEvent(
        new Event("submit", { bubbles: true, cancelable: true }),
      );
    });
    const cancel = new Event("cancel", { bubbles: true, cancelable: true });
    await act(async () => {
      dialog.dispatchEvent(cancel);
    });
    expect(cancel.defaultPrevented).toBe(true);
    let closed = false;
    dialog.addEventListener("close", () => {
      closed = true;
    });
    await act(async () => {
      dialog.dispatchEvent(
        new PointerEvent("pointerdown", { bubbles: true, clientX: 1, clientY: 1 }),
      );
      dialog.dispatchEvent(new MouseEvent("click", { bubbles: true, clientX: 1, clientY: 1 }));
    });
    expect(closed).toBe(false);
    expect(dialog.open).toBe(true);
    expect(createCalls).toBe(1);
    await act(async () => resolveCreate("/home/agent/locked.txt"));
    await waitFor(() => !document.querySelector("dialog[open]"));
  });

  it("keeps an older slow preview from overwriting a newly selected file tab", async () => {
    const mock = installTauri();
    desktopHandlers(mock);
    const originalDir = mock.handlers.get("desktop_directory")!;
    mock.handle("desktop_directory", (args) => {
      const result = originalDir(args) as {
        path: string;
        entries: { name: string; directory: boolean }[];
      };
      if (result.path !== "/home/agent") return result;
      return {
        ...result,
        entries: [
          ...result.entries,
          { name: "slow.txt", directory: false },
          { name: "fast.txt", directory: false },
        ],
      };
    });
    const requested: string[] = [];
    let releaseSlow!: () => void;
    const originalPreview = mock.handlers.get("desktop_preview")!;
    mock.handle("desktop_preview", (args) => {
      const path = String(args.path);
      if (path === "/home/agent/slow.txt") {
        requested.push(path);
        return new Promise((resolve) => {
          releaseSlow = () => resolve({ text: "slow body", image: null, truncated: false });
        });
      }
      if (path === "/home/agent/fast.txt") {
        requested.push(path);
        return { text: "fast body", image: null, truncated: false };
      }
      return originalPreview(args);
    });
    mounted = mountApp(
      <div className="pane">
        <Desktop name="web" active running onDirty={() => {}} onClose={() => {}} />
      </div>,
      mock,
    );
    await waitFor(() => !!button("slow.txt") && !!button("fast.txt"));
    await act(async () => button("slow.txt")!.click());
    await waitFor(() => requested.includes("/home/agent/slow.txt"));
    await act(async () => button("fast.txt")!.click());
    await waitFor(
      () =>
        visibleEditor()?.querySelector<HTMLTextAreaElement>("textarea")?.value === "fast body",
    );
    await act(async () => releaseSlow());
    await settle(80);
    expect(visibleEditor()?.querySelector<HTMLTextAreaElement>("textarea")?.value).toBe(
      "fast body",
    );
    expect(visibleEditor()?.querySelector(".desktop-filepath")?.textContent).toBe(
      "/home/agent/fast.txt",
    );
    const slowTab = [...document.querySelectorAll<HTMLButtonElement>(".desktop-file-tab-select")].find(
      (node) => node.getAttribute("title") === "/home/agent/slow.txt",
    )!;
    await act(async () => slowTab.click());
    await waitFor(
      () => visibleEditor()?.querySelector<HTMLTextAreaElement>("textarea")?.value === "slow body",
    );
  });

  it("releases hidden HTML preview handles on tab switch and re-registers them when shown", async () => {
    const mock = installTauri();
    desktopHandlers(mock);
    const originalDir = mock.handlers.get("desktop_directory")!;
    mock.handle("desktop_directory", (args) => {
      const result = originalDir(args) as {
        path: string;
        entries: { name: string; directory: boolean }[];
      };
      if (result.path !== "/home/agent") return result;
      return {
        ...result,
        entries: [...result.entries, { name: "other.html", directory: false }],
      };
    });
    const originalPreview = mock.handlers.get("desktop_preview")!;
    mock.handle("desktop_preview", (args) => {
      if (String(args.path) === "/home/agent/other.html") {
        return { text: "<h1>Other</h1>", image: null, truncated: false };
      }
      return originalPreview(args);
    });
    let registrations = 0;
    const closed: string[] = [];
    mock.handle("desktop_html_preview", () => {
      registrations += 1;
      return {
        id: `preview-${registrations}`,
        url: `http://127.0.0.1:9999/preview-${registrations}/index.html`,
      };
    });
    mock.handle("desktop_html_preview_close", ({ id }) => {
      closed.push(String(id));
    });
    mounted = mountApp(
      <div className="pane">
        <Desktop name="web" active running onDirty={() => {}} onClose={() => {}} />
      </div>,
      mock,
    );
    await waitFor(() => !!button("index.html") && !!button("other.html"));
    await act(async () => button("index.html")!.click());
    await waitFor(() =>
      !!visibleEditor()?.querySelector("iframe[src]")?.getAttribute("src")?.includes("preview-1"),
    );
    expect(registrations).toBe(1);

    await act(async () => button("other.html")!.click());
    await waitFor(() => closed.includes("preview-1"));
    await waitFor(() =>
      !!visibleEditor()?.querySelector("iframe[src]")?.getAttribute("src")?.includes("preview-2"),
    );

    await act(async () => button("index.html")!.click());
    await waitFor(() => closed.includes("preview-2"));
    await waitFor(() =>
      !!visibleEditor()?.querySelector("iframe[src]")?.getAttribute("src")?.includes("preview-3"),
    );
  });

  it("keeps HTML fullscreen preview active inside the modal dialog", async () => {
    const mock = installTauri();
    desktopHandlers(mock);
    let registrations = 0;
    const closed: string[] = [];
    mock.handle("desktop_html_preview", () => {
      registrations += 1;
      return {
        id: `preview-${registrations}`,
        url: `http://127.0.0.1:9999/preview-${registrations}/index.html`,
      };
    });
    mock.handle("desktop_html_preview_close", ({ id }) => {
      closed.push(String(id));
    });
    mounted = mountApp(
      <div className="pane">
        <Desktop name="web" active running onDirty={() => {}} onClose={() => {}} />
      </div>,
      mock,
    );
    await waitFor(() => !!button("index.html"));
    await act(async () => button("index.html")!.click());
    await waitFor(() => !!visibleEditor()?.querySelector("iframe[src]"));
    const editor = visibleEditor()!;
    await act(async () => button("Open fullscreen preview", editor)!.click());
    await waitFor(() => !!document.querySelector("dialog.markdown-fullscreen-dialog[open]"));
    const dialog = document.querySelector<HTMLDialogElement>("dialog.markdown-fullscreen-dialog[open]")!;
    await waitFor(() => !!dialog.querySelector("iframe[src]"));
    const fullscreenRegistration = registrations;
    expect(closed).toContain(`preview-${fullscreenRegistration - 1}`);
    expect(closed).not.toContain(`preview-${fullscreenRegistration}`);
    await act(async () => button("Close fullscreen preview")!.click());
    await waitFor(() => !document.querySelector("dialog.markdown-fullscreen-dialog"));
    await waitFor(() => registrations > fullscreenRegistration);
    await waitFor(() =>
      !!visibleEditor()
        ?.querySelector("iframe[src]")
        ?.getAttribute("src")
        ?.includes(`preview-${registrations}/`),
    );
    expect(closed).toContain(`preview-${fullscreenRegistration}`);
  });

  it("renders empty, binary, truncated, and special-character file paths", async () => {
    const mock = installTauri();
    desktopHandlers(mock);
    const special = "/home/agent/weird 'name' #1 & [x].txt";
    const originalDir = mock.handlers.get("desktop_directory")!;
    mock.handle("desktop_directory", (args) => {
      const result = originalDir(args) as {
        path: string;
        entries: { name: string; directory: boolean }[];
      };
      if (result.path !== "/home/agent") return result;
      return {
        ...result,
        entries: [
          ...result.entries,
          { name: "empty.txt", directory: false },
          { name: "bin.dat", directory: false },
          { name: "big.md", directory: false },
          { name: "weird 'name' #1 & [x].txt", directory: false },
        ],
      };
    });
    const originalPreview = mock.handlers.get("desktop_preview")!;
    mock.handle("desktop_preview", (args) => {
      const path = String(args.path);
      if (path === "/home/agent/empty.txt") return { text: "", image: null, truncated: false };
      if (path === "/home/agent/bin.dat") return { text: null, image: null, truncated: false };
      if (path === "/home/agent/big.md")
        return { text: "# Partial", image: null, truncated: true };
      if (path === special) return { text: "special body", image: null, truncated: false };
      return originalPreview(args);
    });
    mounted = mountApp(
      <div className="pane">
        <Desktop name="web" active running onDirty={() => {}} onClose={() => {}} />
      </div>,
      mock,
    );
    await waitFor(() => !!button("empty.txt"));
    await act(async () => button("empty.txt")!.click());
    await waitFor(() => visibleEditor()?.querySelector("textarea") !== null);
    expect(visibleEditor()?.querySelector<HTMLTextAreaElement>("textarea")?.value).toBe("");
    await act(async () => button("bin.dat")!.click());
    await waitFor(() => !!visibleEditor()?.textContent?.includes("Binary file."));
    expect(visibleEditor()?.querySelector("textarea")).toBeNull();
    await act(async () => button("big.md")!.click());
    await waitFor(() => !!visibleEditor()?.textContent?.includes("Showing the first 1 MiB"));
    expect(visibleEditor()?.querySelector("textarea")).toBeNull();
    await act(async () => button("weird 'name' #1 & [x].txt")!.click());
    await waitFor(
      () =>
        visibleEditor()?.querySelector<HTMLTextAreaElement>("textarea")?.value === "special body",
    );
    expect(visibleEditor()?.querySelector(".desktop-filepath")?.textContent).toBe(special);
  });

  it("emits the auto-host-port unpublish binding and handles row errors", async () => {
    const mock = installTauri();
    desktopHandlers(mock);
    const bindings: Record<string, unknown>[] = [];
    mock.handle("desktop_ports", ({ binding }) => {
      if (binding) {
        bindings.push(binding as Record<string, unknown>);
        throw new Error("unpublish failed");
      }
      return [
        {
          host_ip: "127.0.0.1",
          host_port: null,
          sandbox_port: 8080,
          protocol: "tcp4",
          active: true,
          state: "active",
        },
        {
          host_ip: "::1",
          host_port: 4000,
          sandbox_port: 9000,
          protocol: "tcp6",
          active: false,
          state: "inactive",
        },
      ];
    });
    mounted = mountApp(<Ports name="web" hidden={false} />, mock);
    await waitFor(() => document.querySelectorAll(".desktop-port-row").length === 2);
    expect(document.body.textContent).toContain("Auto host port → 8080/tcp4");
    expect(document.body.textContent).toContain("[::1]:4000 → 9000/tcp6");
    const autoRow = [...document.querySelectorAll<HTMLElement>(".desktop-port-row")].find((row) =>
      row.textContent?.includes("Auto host port"),
    )!;
    await act(async () => autoRow.querySelector<HTMLButtonElement>(".btn.danger")!.click());
    await waitFor(() => !!document.querySelector(".toast.error"));
    expect(document.querySelector(".toast.error")?.textContent).toContain("unpublish failed");
    expect(bindings[0]).toMatchObject({
      host_ip: "127.0.0.1",
      host: undefined,
      remote: 8080,
      protocol: "tcp4",
      publish: false,
    });
    expect(document.querySelectorAll(".desktop-port-row")).toHaveLength(2);
  });

  it("navigates the Open options menu with the keyboard and restores focus on Escape", async () => {
    const mock = installTauri();
    sandboxHandlers(mock, "ready");
    mounted = mountApp(<App />, mock);
    await waitFor(() => !!document.querySelector('[data-sandbox="web"]'));
    const trigger = document.querySelector<HTMLButtonElement>(
      '[data-sandbox="web"] .open-options',
    )!;
    await act(async () => trigger.focus());
    await act(async () => {
      trigger.dispatchEvent(
        new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true, cancelable: true }),
      );
    });
    await waitFor(() => !!document.querySelector(".open-menu"));
    expect(document.activeElement?.textContent).toContain("Sandy Desktop");
    await act(async () => {
      document.activeElement!.dispatchEvent(
        new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true, cancelable: true }),
      );
    });
    expect(document.activeElement?.textContent).toContain("VS Code");
    await act(async () => {
      document.activeElement!.dispatchEvent(
        new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }),
      );
    });
    await waitFor(() => !document.querySelector(".open-menu"));
    expect(document.activeElement).toBe(trigger);
  });

  it("remembers valid methods, rejects invalid storage values, and guards dirty desktops", async () => {
    localStorage.setItem("sandy.openMethod", "bogus");
    const mock = installTauri();
    sandboxHandlers(mock, "ready");
    const read = mock.handlers.get("sandboxes")!;
    mock.handle("sandboxes", () => [
      ...(read({}) as Record<string, unknown>[]),
      { name: "other", state: "running", agent: "claude", workspaces: [] },
    ]);
    mounted = mountApp(<App />, mock);
    await waitFor(() => !!document.querySelector('[data-sandbox="web"]'));
    const webRow = document.querySelector<HTMLElement>('[data-sandbox="web"]')!;
    // Invalid stored method falls back to Sandy Desktop.
    expect(webRow.querySelector(".rowaction button")?.getAttribute("title")).toBe(
      "Open web with Sandy Desktop",
    );
    const open = button("Open web", webRow)!;
    await act(async () => open.click());
    await waitFor(() => document.body.textContent?.includes("Sandy Desktop · web") ?? false);
    expect(document.body.textContent).toContain("Sandy Desktop · web");
    // Rail navigation away and back preserves the desktop instance and its draft.
    await waitFor(() => !!button("README.md"));
    await act(async () => button("README.md")!.click());
    await waitFor(() => !!visibleEditor()?.querySelector(".markdown-body h1"));
    await act(async () => button("Text", visibleEditor()!)!.click());
    await setInput(visibleEditor()!.querySelector<HTMLTextAreaElement>("textarea")!, "draft");
    await act(async () => button("Templates")!.click());
    const railDesktop = () =>
      [...document.querySelectorAll<HTMLButtonElement>(".rail button")].find((node) =>
        (node.getAttribute("aria-label") ?? "").includes("Desktop · web"),
      )!;
    await waitFor(() => !!railDesktop());
    await act(async () => railDesktop().click());
    await waitFor(() => !!visibleEditor()?.querySelector("textarea"));
    expect(visibleEditor()?.querySelector("textarea")?.value).toBe("draft");
    // Opening a different desktop while the current one is dirty is blocked with a toast.
    const railNav = (title: string) =>
      document.querySelector<HTMLButtonElement>(`.rail-nav-btn[title="${title}"]`)!;
    await act(async () => railNav("Sandboxes").click());
    await waitFor(() => !!document.querySelector('[data-sandbox="other"]'));
    await act(async () => button("Open other")!.click());
    await waitFor(() => !!document.querySelector(".toast"));
    expect(document.querySelector(".toast")?.textContent).toContain(
      "Save or discard your edits in web before opening another desktop.",
    );
    expect(document.body.textContent).not.toContain("Sandy Desktop · other");
    // Discarding clears the guard and lets the other desktop open.
    await act(async () => railDesktop().click());
    await waitFor(() => !!visibleEditor()?.querySelector("textarea"));
    await act(async () => button("Discard", visibleEditor()!)!.click());
    await act(async () => railNav("Sandboxes").click());
    await act(async () => button("Open other")!.click());
    await waitFor(() => document.body.textContent?.includes("Sandy Desktop · other") ?? false);
  });
});

describe("seeded interaction fuzzers", () => {
  const lcg = (seed: number) => {
    let state = seed >>> 0;
    return () => {
      state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
      return state / 0x1_0000_0000;
    };
  };

  it("fuzzes tab, draft, save, discard, and close interactions with fixed seed", async () => {
    const files = new Map<string, { text: string | null; truncated: boolean }>([
      ["/home/agent/alpha.txt", { text: "alpha body", truncated: false }],
      ["/home/agent/beta.txt", { text: "beta\r\nsecond", truncated: false }],
      ["/home/agent/cr.txt", { text: "one\rtwo", truncated: false }],
      ["/home/agent/empty.txt", { text: "", truncated: false }],
      ["/home/agent/bin.dat", { text: null, truncated: false }],
      ["/home/agent/big.txt", { text: "partial", truncated: true }],
      ["/home/agent/odd 'q' #1.txt", { text: "special body", truncated: false }],
    ]);
    const mock = installTauri();
    desktopHandlers(mock);
    mock.handle("desktop_directory", ({ path }) => {
      const current = String(path) || "/home/agent";
      if (current !== "/home/agent") throw new Error("No such folder.");
      return {
        path: current,
        entries: [...files.keys()].map((path) => ({
          name: path.slice(path.lastIndexOf("/") + 1),
          directory: false,
        })),
      };
    });
    mock.handle("desktop_preview", ({ path }) => {
      const content = files.get(String(path));
      if (!content) throw new Error("File not found.");
      return { ...content, image: null };
    });
    mock.handle("desktop_save", ({ path, original, text }) => {
      const entry = files.get(String(path));
      if (!entry || entry.text !== original) throw new Error("File changed outside the editor.");
      entry.text = String(text);
    });
    const errors: string[] = [];
    const previousError = console.error;
    console.error = (...args: Parameters<typeof console.error>) => {
      errors.push(args.map(String).join(" "));
    };
    try {
      mounted = mountApp(
        <div className="pane">
          <Desktop name="web" active running onDirty={() => {}} onClose={() => {}} />
        </div>,
        mock,
      );
      await waitFor(() => !!button("alpha.txt"));
      const random = lcg(0x5a17_c0de);
      const tabs = () => [...document.querySelectorAll<HTMLElement>(".desktop-file-tab")];
      const activeTab = () => tabs().find((tab) => tab.dataset.active === "true");
      const isDirtyTab = (tab: HTMLElement | undefined) =>
        !!tab?.textContent?.includes("•");
      for (let step = 0; step < 30; step += 1) {
        const currentTabs = tabs();
        const active = activeTab();
        const activeDirty = isDirtyTab(active);
        const roll = random();
        if (activeDirty && roll < 0.22) {
          await act(async () => button("Discard", visibleEditor()!)!.click());
          await settle(15);
          expect(isDirtyTab(activeTab())).toBe(false);
        } else if (activeDirty && roll < 0.5) {
          await act(async () => button("Save", visibleEditor()!)!.click());
          await waitFor(() => !isDirtyTab(activeTab()));
          expect(visibleEditor()?.textContent ?? "").not.toContain("File error");
        } else if (activeDirty && roll < 0.7) {
          const count = currentTabs.length;
          const close = active!.querySelector<HTMLButtonElement>(".desktop-file-tab-close")!;
          await act(async () => close.click());
          await settle(20);
          expect(tabs()).toHaveLength(count);
          expect(isDirtyTab(activeTab())).toBe(true);
          expect(visibleEditor()?.textContent).toContain("Save or discard");
        } else if (currentTabs.length > 0 && roll < 0.82) {
          const target = currentTabs[Math.floor(random() * currentTabs.length)];
          const dirty = isDirtyTab(target);
          const beforeCount = currentTabs.length;
          await act(async () =>
            target.querySelector<HTMLButtonElement>(".desktop-file-tab-close")!.click(),
          );
          await settle(15);
          if (dirty) {
            expect(tabs()).toHaveLength(beforeCount);
          } else {
            expect(tabs()).toHaveLength(beforeCount - 1);
          }
        } else if (currentTabs.length > 0 && roll < 0.9) {
          const target = currentTabs[Math.floor(random() * currentTabs.length)];
          await act(async () =>
            target.querySelector<HTMLButtonElement>(".desktop-file-tab-select")!.click(),
          );
          await settle(10);
        } else {
          const entries = [
            ...document.querySelectorAll<HTMLButtonElement>(".desktop-explorer .desktop-file"),
          ];
          if (entries.length > 0) {
            const entry = entries[Math.floor(random() * entries.length)];
            await act(async () => entry.click());
            await settle(20);
            const area = visibleEditor()?.querySelector<HTMLTextAreaElement>("textarea");
            if (area && random() < 0.65) {
              await setInput(area, `draft-${step}`);
              await settle(15);
              expect(isDirtyTab(activeTab())).toBe(true);
              expect(visibleEditor()?.querySelector("textarea")?.value).toBe(`draft-${step}`);
            }
          }
        }
        const titles = tabs().map(
          (tab) => tab.querySelector(".desktop-file-tab-select")?.getAttribute("title") ?? "",
        );
        expect(new Set(titles).size).toBe(titles.length);
        for (const tab of tabs()) {
          expect(tab.querySelector(".desktop-file-tab-close")).not.toBeNull();
        }
        const activeEditor = visibleEditor();
        if (activeEditor && activeTab()) {
          expect(Boolean(button("Discard", activeEditor))).toBe(isDirtyTab(activeTab()));
        }
      }
    } finally {
      console.error = previousError;
    }
    expect(
      errors.filter((message) =>
        /Encountered two children with the same key|unique "key" prop|same key/.test(message),
      ),
    ).toEqual([]);
  });

  it("fuzzes backdrop pointerdown/click coordinates on the fullscreen dialog with fixed seed", async () => {
    await openDesktop();
    await act(async () => button("README.md")!.click());
    await waitFor(() => !!visibleEditor()?.querySelector(".markdown-body h1"));
    const editor = visibleEditor()!;
    const openFullscreen = async () => {
      if (document.querySelector("dialog.markdown-fullscreen-dialog[open]")) return;
      await waitFor(() => !!button("Open fullscreen preview", editor));
      await act(async () => button("Open fullscreen preview", editor)!.click());
      await waitFor(() => !!document.querySelector("dialog.markdown-fullscreen-dialog[open]"));
    };
    await openFullscreen();
    const random = lcg(0x0bad_f00d);
    for (let _step = 0; _step < 16; _step += 1) {
      const dialog = document.querySelector<HTMLDialogElement>(
        "dialog.markdown-fullscreen-dialog[open]",
      )!;
      const rect = dialog.getBoundingClientRect();
      const inside = { x: rect.left + rect.width / 2, y: rect.top + 12 };
      const outside = {
        x: rect.left > 4 ? rect.left - 4 : Math.min(window.innerWidth - 2, rect.right + 4),
        y: rect.top > 4 ? rect.top - 4 : Math.min(window.innerHeight - 2, rect.bottom + 4),
      };
      const downInside = random() < 0.5;
      const upInside = random() < 0.5;
      const emitClick = random() < 0.85;
      const down = downInside ? inside : outside;
      const up = upInside ? inside : outside;
      const target = downInside
        ? (dialog.querySelector<HTMLElement>(".markdown-fullscreen-body") ?? dialog)
        : dialog;
      await act(async () => {
        target.dispatchEvent(
          new PointerEvent("pointerdown", {
            bubbles: true,
            clientX: down.x,
            clientY: down.y,
          }),
        );
        if (emitClick) {
          dialog.dispatchEvent(
            new MouseEvent("click", { bubbles: true, clientX: up.x, clientY: up.y }),
          );
        }
      });
      const shouldClose = emitClick && !downInside && !upInside;
      if (shouldClose) {
        await waitFor(() => !document.querySelector("dialog.markdown-fullscreen-dialog"));
      } else {
        expect(document.querySelector("dialog.markdown-fullscreen-dialog[open]")).not.toBeNull();
      }
      await openFullscreen();
    }
  });

  it("ignores an inside-to-outside drag click once and then closes on a real backdrop click", async () => {
    await openDesktop();
    await act(async () => button("README.md")!.click());
    await waitFor(() => !!visibleEditor()?.querySelector(".markdown-body h1"));
    const editor = visibleEditor()!;
    await act(async () => button("Open fullscreen preview", editor)!.click());
    await waitFor(() => !!document.querySelector("dialog.markdown-fullscreen-dialog[open]"));
    const dialog = document.querySelector<HTMLDialogElement>(
      "dialog.markdown-fullscreen-dialog[open]",
    )!;
    const rect = dialog.getBoundingClientRect();
    const inside = dialog.querySelector<HTMLElement>(".markdown-fullscreen-body")!;
    const outside = { x: rect.left - 4, y: rect.top - 4 };
    await act(async () => {
      inside.dispatchEvent(
        new PointerEvent("pointerdown", { bubbles: true, clientX: rect.left + 20, clientY: rect.top + 20 }),
      );
      dialog.dispatchEvent(
        new MouseEvent("click", { bubbles: true, clientX: outside.x, clientY: outside.y }),
      );
    });
    expect(document.querySelector("dialog.markdown-fullscreen-dialog[open]")).not.toBeNull();
    await act(async () => {
      dialog.dispatchEvent(
        new PointerEvent("pointerdown", { bubbles: true, clientX: outside.x, clientY: outside.y }),
      );
      dialog.dispatchEvent(
        new MouseEvent("click", { bubbles: true, clientX: outside.x, clientY: outside.y }),
      );
    });
    await waitFor(() => !document.querySelector("dialog.markdown-fullscreen-dialog[open]"));
  });
});

describe("desktop state and focus races", () => {
  it("keeps explicit Explorer refresh errors when window focus tries to refresh concurrently", async () => {
    const mock = installTauri();
    desktopHandlers(mock);
    let calls = 0;
    let holdNext = false;
    let rejectRefresh!: (failure: Error) => void;
    const original = mock.handlers.get("desktop_directory")!;
    mock.handle("desktop_directory", (args) => {
      calls += 1;
      if (holdNext && String(args.path) === "/home/agent") {
        holdNext = false;
        return new Promise((_resolve, reject) => {
          rejectRefresh = reject;
        });
      }
      return original(args);
    });
    mounted = mountApp(
      <div className="pane">
        <Desktop name="web" active running onDirty={() => {}} onClose={() => {}} />
      </div>,
      mock,
    );
    await waitFor(() => !!button("src"));
    holdNext = true;
    await act(async () => button("Refresh folder")!.click());
    await waitFor(() => typeof rejectRefresh === "function");
    const afterRefresh = calls;
    await act(async () => window.dispatchEvent(new Event("focus")));
    await settle(80);
    expect(calls, "a background focus refresh must wait for the explicit read").toBe(afterRefresh);
    await act(async () => rejectRefresh(new Error("refresh denied")));
    await waitFor(() => document.body.textContent?.includes("refresh denied") ?? false);
    expect(button("src"), "the last successful listing stays visible").toBeDefined();
  });

  it("does not overlap pending silent Explorer refreshes and ignores stale folder results", async () => {
    const mock = installTauri();
    desktopHandlers(mock);
    let calls = 0;
    let holdSilent = false;
    let releaseSilent!: () => void;
    let holdSrc = false;
    let releaseSrc!: () => void;
    const original = mock.handlers.get("desktop_directory")!;
    mock.handle("desktop_directory", (args) => {
      calls += 1;
      const path = String(args.path);
      if (holdSilent && path === "/home/agent") {
        holdSilent = false;
        return new Promise((resolve) => {
          releaseSilent = () => resolve(original(args));
        });
      }
      if (holdSrc && path === "/home/agent/src") {
        holdSrc = false;
        return new Promise((resolve) => {
          releaseSrc = () => resolve(original(args));
        });
      }
      return original(args);
    });
    mounted = mountApp(
      <div className="pane">
        <Desktop name="web" active running onDirty={() => {}} onClose={() => {}} />
      </div>,
      mock,
    );
    await waitFor(() => !!button("src"));
    holdSilent = true;
    await act(async () => window.dispatchEvent(new Event("focus")));
    await waitFor(() => typeof releaseSilent === "function");
    const afterSilent = calls;
    await act(async () => window.dispatchEvent(new Event("focus")));
    await settle(80);
    expect(calls, "a second silent refresh must not overlap the pending read").toBe(afterSilent);
    await act(async () => releaseSilent());
    await settle(40);

    // A slow navigation superseded by a newer one must not replace the displayed folder.
    const address = document.querySelector<HTMLInputElement>('input[aria-label="Sandbox folder"]')!;
    holdSrc = true;
    await setInput(address, "/home/agent/src");
    await act(async () => button("Go to folder")!.click());
    await waitFor(() => typeof releaseSrc === "function");
    await setInput(address, "/home/agent");
    await act(async () => button("Go to folder")!.click());
    await waitFor(() => !!button("README.md"));
    await act(async () => releaseSrc());
    await settle(80);
    expect(button("src")).toBeDefined();
    expect(button("app.ts")).toBeUndefined();
    expect(address.value).toBe("/home/agent");
  });

  it("drops create notices whose completion refresh was superseded by navigation", async () => {
    const mock = installTauri();
    desktopHandlers(mock);
    let holdRoot = false;
    let releaseRoot!: () => void;
    const original = mock.handlers.get("desktop_directory")!;
    mock.handle("desktop_directory", (args) => {
      if (holdRoot && String(args.path) === "/home/agent") {
        holdRoot = false;
        return new Promise((resolve) => {
          releaseRoot = () => resolve(original(args));
        });
      }
      return original(args);
    });
    mounted = mountApp(
      <div className="pane">
        <Desktop name="web" active running onDirty={() => {}} onClose={() => {}} />
      </div>,
      mock,
    );
    await waitFor(() => !!button("src"));
    await act(async () => button("New file")!.click());
    await waitFor(() => !!document.querySelector("dialog[open]"));
    const dialog = document.querySelector<HTMLDialogElement>("dialog[open]")!;
    await setInput(dialog.querySelector<HTMLInputElement>("input")!, "created.txt");
    holdRoot = true;
    await act(async () => button("Create file", dialog)!.click());
    await waitFor(() => typeof releaseRoot === "function" && !document.querySelector("dialog[open]"));
    await act(async () => button("src")!.click());
    await waitFor(() => !!button("app.ts"));
    await act(async () => releaseRoot());
    await settle(80);
    expect(button("app.ts")).toBeDefined();
    expect(document.body.textContent).not.toContain("Created created.txt.");
  });

  it("ignores stale StrictMode Ports responses and keeps busy until the latest read settles", async () => {
    const mock = installTauri();
    desktopHandlers(mock);
    const pending: Array<{ resolve: (rows: unknown) => void }> = [];
    mock.handle("desktop_ports", () => new Promise((resolve) => pending.push({ resolve })));
    mounted = mountApp(
      <StrictMode>
        <Ports name="web" hidden={false} />
      </StrictMode>,
      mock,
    );
    await waitFor(() => pending.length === 2);
    await act(async () =>
      pending[0].resolve([
        {
          host_ip: "127.0.0.1",
          host_port: 3000,
          sandbox_port: 80,
          protocol: "tcp4",
          active: true,
          state: "active",
        },
      ]),
    );
    await settle(40);
    expect(document.body.textContent).not.toContain("127.0.0.1:3000");
    expect(document.body.textContent).toContain("Reading published ports");
    expect(button("Refresh ports")?.getAttribute("aria-disabled")).toBe("true");
    await act(async () =>
      pending[1].resolve([
        {
          host_ip: "127.0.0.1",
          host_port: 8080,
          sandbox_port: 80,
          protocol: "tcp4",
          active: true,
          state: "active",
        },
      ]),
    );
    await waitFor(() => document.body.textContent?.includes("127.0.0.1:8080") ?? false);
    expect(button("Refresh ports")?.getAttribute("aria-disabled")).toBeNull();
  });

  it("Ports ignores an older StrictMode response after the newer read succeeds", async () => {
    const mock = installTauri();
    desktopHandlers(mock);
    const pending: Array<{ resolve: (rows: unknown) => void; reject: (failure: Error) => void }> = [];
    mock.handle(
      "desktop_ports",
      () => new Promise((resolve, reject) => pending.push({ resolve, reject })),
    );
    mounted = mountApp(
      <StrictMode>
        <Ports name="web" hidden={false} />
      </StrictMode>,
      mock,
    );
    await waitFor(() => pending.length === 2);
    await act(async () =>
      pending[1].resolve([
        {
          host_ip: "127.0.0.1",
          host_port: 8080,
          sandbox_port: 80,
          protocol: "tcp4",
          active: true,
          state: "active",
        },
      ]),
    );
    await waitFor(() => document.body.textContent?.includes("127.0.0.1:8080") ?? false);
    await act(async () =>
      pending[0].resolve([
        {
          host_ip: "127.0.0.1",
          host_port: 3000,
          sandbox_port: 80,
          protocol: "tcp4",
          active: true,
          state: "active",
        },
      ]),
    );
    await settle(40);
    expect(document.body.textContent).toContain("127.0.0.1:8080");
    expect(document.body.textContent).not.toContain("127.0.0.1:3000");
    expect(document.querySelector(".banner.error")).toBeNull();
  });

  it("keeps focus on Explorer actions during slow downloads and uploads", async () => {
    const mock = installTauri();
    desktopHandlers(mock);
    let releaseDownload!: () => void;
    let releaseUpload!: () => void;
    mock.handle("desktop_download", () => {
      return new Promise<boolean>((resolve) => {
        releaseDownload = () => resolve(true);
      });
    });
    mock.handle("desktop_upload", () => {
      return new Promise<number>((resolve) => {
        releaseUpload = () => resolve(1);
      });
    });
    mounted = mountApp(
      <div className="pane">
        <Desktop name="web" active running onDirty={() => {}} onClose={() => {}} />
      </div>,
      mock,
    );
    await waitFor(() => !!button("src"));
    const actions = button("Actions for README.md")!;
    await act(async () => actions.focus());
    await act(async () => actions.click());
    await waitFor(() => !!menuItem("Download"));
    await act(async () => menuItem("Download")!.click());
    await waitFor(() => typeof releaseDownload === "function");
    expect(document.activeElement).toBe(actions);
    expect(actions.getAttribute("aria-disabled")).toBe("true");
    await act(async () => releaseDownload());
    await waitFor(() => actions.getAttribute("aria-disabled") === null);
    expect(document.activeElement).toBe(actions);

    const upload = button("Upload files")!;
    await act(async () => upload.focus());
    await act(async () => upload.click());
    await waitFor(() => typeof releaseUpload === "function");
    expect(document.activeElement).toBe(upload);
    expect(upload.getAttribute("aria-disabled")).toBe("true");
    await act(async () => releaseUpload());
    await waitFor(() => upload.getAttribute("aria-disabled") === null);
    expect(document.activeElement).toBe(upload);
  });

  it("keeps focus on ExplorerDialog input while busy and after an error re-enables it", async () => {
    const mock = installTauri();
    desktopHandlers(mock);
    let rejectCreate!: (failure: Error) => void;
    mock.handle("desktop_create", () => {
      return new Promise<string>((_resolve, reject) => {
        rejectCreate = reject;
      });
    });
    mounted = mountApp(
      <div className="pane">
        <Desktop name="web" active running onDirty={() => {}} onClose={() => {}} />
      </div>,
      mock,
    );
    await waitFor(() => !!button("src"));
    await act(async () => button("New file")!.click());
    await waitFor(() => !!document.querySelector("dialog[open]"));
    const dialog = document.querySelector<HTMLDialogElement>("dialog[open]")!;
    const input = dialog.querySelector<HTMLInputElement>("input")!;
    await setInput(input, "slow.txt");
    await act(async () => {
      input.focus();
      dialog.querySelector("form")!.dispatchEvent(
        new Event("submit", { bubbles: true, cancelable: true }),
      );
    });
    await waitFor(() => typeof rejectCreate === "function");
    expect(document.activeElement).toBe(input);
    expect(input.readOnly).toBe(true);
    expect(input.getAttribute("aria-disabled")).toBe("true");
    await act(async () => rejectCreate(new Error("disk full")));
    await waitFor(() => !!dialog.querySelector(".banner.error"));
    expect(document.activeElement).toBe(input);
    expect(input.readOnly).toBe(false);
    expect(input.getAttribute("aria-disabled")).toBeNull();
  });

  it("restores focus to the menu trigger when a dirty rename is guarded", async () => {
    await openDesktop();
    await act(async () => button("README.md")!.click());
    await waitFor(() => !!visibleEditor()?.querySelector(".markdown-body h1"));
    await act(async () => button("Text", visibleEditor()!)!.click());
    await setInput(visibleEditor()!.querySelector<HTMLTextAreaElement>("textarea")!, "draft");
    await act(async () => button("logo.svg")!.click());
    await waitFor(() => !!visibleEditor()?.querySelector('img[alt="logo.svg"]'));
    await openEntryMenu("README.md");
    await act(async () => menuItem("Rename")!.click());
    await waitFor(() => !!visibleEditor()?.textContent?.includes("Save or discard"));
    expect(document.activeElement).toBe(button("Actions for README.md"));
  });

  it("keeps focus inside Properties while retrying and after a retry fails", async () => {
    let retryHooks: { rejectRetry: (failure: Error) => void; releaseSuccess: () => void } | undefined;
    await openDesktop((m) => {
      const original = m.handlers.get("desktop_properties")!;
      let calls = 0;
      let rejectRetry!: (failure: Error) => void;
      let releaseSuccess!: () => void;
      m.handle("desktop_properties", (args) => {
        if (String(args.path) !== "/home/agent/photo.jpg") return original(args);
        calls += 1;
        if (calls === 1) throw new Error("stat failed");
        if (calls === 2) {
          return new Promise((_resolve, reject) => {
            rejectRetry = reject;
          });
        }
        return new Promise((resolve) => {
          releaseSuccess = () => resolve(original(args));
        });
      });
      retryHooks = {
        get rejectRetry() {
          return rejectRetry;
        },
        get releaseSuccess() {
          return releaseSuccess;
        },
      } as { rejectRetry: (failure: Error) => void; releaseSuccess: () => void };
    });
    await openEntryMenu("photo.jpg");
    await act(async () => menuItem("Properties")!.click());
    await waitFor(() => !!document.querySelector("dialog.desktop-properties-dialog[open]"));
    const dialog = document.querySelector<HTMLDialogElement>(
      "dialog.desktop-properties-dialog[open]",
    )!;
    await waitFor(() => dialog.textContent?.includes("stat failed") ?? false);
    await act(async () => {
      const retry = button("Try again", dialog)!;
      retry.focus();
      retry.click();
    });
    await waitFor(() => typeof retryHooks!.rejectRetry === "function");
    expect(dialog.contains(document.activeElement)).toBe(true);
    expect(document.activeElement).not.toBe(document.body);
    await act(async () => retryHooks!.rejectRetry(new Error("still failed")));
    await waitFor(() => dialog.textContent?.includes("still failed") ?? false);
    expect(document.activeElement).toBe(button("Try again", dialog));
    await act(async () => button("Try again", dialog)!.click());
    await waitFor(() => typeof retryHooks!.releaseSuccess === "function");
    expect(dialog.contains(document.activeElement)).toBe(true);
    expect(document.activeElement).not.toBe(document.body);
    await act(async () => retryHooks!.releaseSuccess());
    await waitFor(() => dialog.textContent?.includes("EXIF metadata") ?? false);
    expect(dialog.contains(document.activeElement)).toBe(true);
    expect(document.activeElement).not.toBe(document.body);
  });

  it("keeps Ports focus on busy controls and a remaining row after removal", async () => {
    const mock = installTauri();
    desktopHandlers(mock);
    let rows = [
      { host_ip: "127.0.0.1", host_port: 3000, sandbox_port: 80, protocol: "tcp4", active: true, state: "active" },
      { host_ip: "127.0.0.1", host_port: 4000, sandbox_port: 90, protocol: "tcp4", active: true, state: "active" },
    ];
    let holdRefresh = false;
    let releaseRefresh: (() => void) | undefined;
    let releaseRemove: (() => void) | undefined;
    mock.handle(
      "desktop_ports",
      ({ binding }: { binding?: { host?: number; remote?: number } }) => {
        if (binding) {
          rows = rows.filter(
            (row) =>
              !(row.host_port === binding.host && row.sandbox_port === binding.remote),
          );
          return new Promise((resolve) => {
            releaseRemove = () => resolve(rows);
          });
        }
        if (holdRefresh) {
          return new Promise((resolve) => {
            releaseRefresh = () => resolve(rows);
          });
        }
        return rows;
      },
    );
    mounted = mountApp(<Ports name="web" hidden={false} />, mock);
    await waitFor(() => document.querySelectorAll(".desktop-port-row").length === 2);
    const refresh = button("Refresh ports")!;
    holdRefresh = true;
    await act(async () => {
      refresh.focus();
      refresh.click();
    });
    await waitFor(() => typeof releaseRefresh === "function");
    expect(document.activeElement).toBe(refresh);
    expect(refresh.getAttribute("aria-disabled")).toBe("true");
    await act(async () => releaseRefresh!());
    await waitFor(() => refresh.getAttribute("aria-disabled") === null);
    expect(document.activeElement).toBe(refresh);

    const firstRemove = document.querySelector<HTMLButtonElement>(
      ".desktop-port-row .btn.danger",
    )!;
    await act(async () => {
      firstRemove.focus();
      firstRemove.click();
    });
    await waitFor(() => typeof releaseRemove === "function");
    expect(document.activeElement).toBe(firstRemove);
    expect(firstRemove.getAttribute("aria-disabled")).toBe("true");
    await act(async () => releaseRemove!());
    await waitFor(() => document.querySelectorAll(".desktop-port-row").length === 1);
    const remainingRemove = document.querySelector<HTMLButtonElement>(
      ".desktop-port-row .btn.danger",
    )!;
    expect(document.activeElement).toBe(remainingRemove);

    releaseRemove = undefined;
    await act(async () => remainingRemove.click());
    await waitFor(() => typeof releaseRemove === "function");
    await act(async () => releaseRemove!());
    await waitFor(() => document.querySelectorAll(".desktop-port-row").length === 0);
    expect(document.activeElement).toBe(refresh);
  });

  it("focuses the active fixed tab when closing an inactive sole file tab", async () => {
    await openDesktop();
    await act(async () => button("README.md")!.click());
    await waitFor(() => !!visibleEditor()?.querySelector(".markdown-body h1"));
    await act(async () => button("Chat")!.click());
    await waitFor(() => document.querySelector(".desktop-editor")?.hasAttribute("hidden") ?? false);
    const close = button("Close README.md")!;
    await act(async () => {
      close.focus();
      close.click();
    });
    await waitFor(() => !button("Close README.md"));
    expect(document.activeElement).not.toBe(document.body);
    expect(document.activeElement).toBe(button("Chat"));
  });

  it("moves focus to a neighbor tab when closing a clean file tab unmounts its close button", async () => {
    await openDesktop();
    await act(async () => button("README.md")!.click());
    await waitFor(() => !!visibleEditor()?.querySelector(".markdown-body h1"));
    await act(async () => button("logo.svg")!.click());
    await waitFor(() => !!visibleEditor()?.querySelector('img[alt="logo.svg"]'));
    const closeReadme = button("Close README.md")!;
    await act(async () => {
      closeReadme.focus();
      closeReadme.click();
    });
    await waitFor(() => !button("Close README.md"));
    const logoSelect = document.querySelector<HTMLButtonElement>(
      '.desktop-file-tab-select[title="/home/agent/logo.svg"]',
    );
    expect(document.activeElement).toBe(logoSelect);
    const closeLogo = button("Close logo.svg")!;
    await act(async () => {
      closeLogo.focus();
      closeLogo.click();
    });
    await waitFor(() => !button("Close logo.svg"));
    expect(button("Chat")?.getAttribute("aria-pressed")).toBe("true");
    expect(document.activeElement).not.toBe(document.body);
  });
});
