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
  mock.handle("desktop_preview", (args) =>
    String(args.path) === path ? { text, image: null, truncated: false } : original(args),
  );
};

describe("desktop editor and dialog regressions", () => {
  it("clears dirty state when toggling a CRLF task back and preserves CR line endings on save", async () => {
    const saved: { original: string; text: string }[] = [];
    await openDesktop((m) => {
      previewText(m, "/home/agent/README.md", "- [ ] one\r\n- [ ] two");
      previewText(m, "/home/agent/src/app.ts", "line1\rline2");
      m.handle("desktop_save", ({ original, text }) => {
        saved.push({ original: String(original), text: String(text) });
      });
    });

    await act(async () => button("README.md")!.click());
    await waitFor(() => !!visibleEditor()?.querySelector("#md-task-0"));
    const editor = visibleEditor()!;
    await act(async () => editor.querySelector<HTMLElement>("#md-task-0")!.click());
    await waitFor(() => editor.querySelectorAll(".md-checked").length === 1);
    await act(async () => editor.querySelector<HTMLElement>("#md-task-0")!.click());
    await waitFor(() => editor.querySelectorAll(".md-checked").length === 0);
    expect(button("Discard", editor)).toBeUndefined();
    expect(button("Save", editor)?.disabled).toBe(true);

    await act(async () => button("src")!.click());
    await waitFor(() => !!button("app.ts"));
    await act(async () => button("app.ts")!.click());
    await waitFor(() => !!visibleEditor()?.querySelector("textarea"));
    await setInput(visibleEditor()!.querySelector<HTMLTextAreaElement>("textarea")!, "changed\nline2");
    await act(async () => button("Save", visibleEditor()!)!.click());
    await waitFor(() => saved.length === 1);
    expect(saved[0]).toEqual({ original: "line1\rline2", text: "changed\rline2" });
  });

  it("keeps task edits made during a slow save and keeps checkbox focus on keyboard toggle", async () => {
    let releaseSave!: () => void;
    const saved: string[] = [];
    await openDesktop((m) => {
      previewText(m, "/home/agent/README.md", "- [ ] one\n- [ ] two");
      m.handle("desktop_save", async ({ text }) => {
        saved.push(String(text));
        if (saved.length === 1) {
          await new Promise<void>((resolve) => {
            releaseSave = resolve;
          });
        }
      });
    });
    await act(async () => button("README.md")!.click());
    await waitFor(() => !!visibleEditor()?.querySelector("#md-task-0"));
    const editor = visibleEditor()!;
    const first = editor.querySelector<HTMLElement>("#md-task-0")!;
    await act(async () => first.focus());
    await act(async () => {
      first.dispatchEvent(new KeyboardEvent("keydown", { key: " ", bubbles: true, cancelable: true }));
    });
    await waitFor(() => editor.querySelectorAll(".md-checked").length === 1);
    expect(document.activeElement?.id).toBe("md-task-0");

    await act(async () => button("Save", editor)!.click());
    await waitFor(() => saved.length === 1 && typeof releaseSave === "function");
    await act(async () => editor.querySelector<HTMLElement>("#md-task-1")!.click());
    await waitFor(() => editor.querySelectorAll(".md-checked").length === 2);
    await act(async () => releaseSave());
    await settle(60);
    expect(button("Save", editor)?.disabled).toBe(false);
    await act(async () => button("Save", editor)!.click());
    await waitFor(() => saved.length === 2);
    expect(saved).toEqual(["- [x] one\n- [ ] two", "- [x] one\n- [x] two"]);
  });

  it("validates control/surrogate names and keeps ExplorerDialog locked and focused while busy", async () => {
    let rejectCreate!: (failure: Error) => void;
    await openDesktop((m) => {
      m.handle(
        "desktop_create",
        () =>
          new Promise<string>((_resolve, reject) => {
            rejectCreate = reject;
          }),
      );
    });
    await act(async () => button("New file")!.click());
    await waitFor(() => !!document.querySelector("dialog[open]"));
    const dialog = document.querySelector<HTMLDialogElement>("dialog[open]")!;
    const input = dialog.querySelector<HTMLInputElement>("input")!;

    await setInput(input, "bad\u0085name");
    expect(button("Create file", dialog)?.disabled).toBe(true);
    await setInput(input, "bad\uD800name");
    expect(button("Create file", dialog)?.disabled).toBe(true);

    await setInput(input, "slow.txt");
    await act(async () => {
      input.focus();
      dialog.querySelector("form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    });
    await waitFor(() => typeof rejectCreate === "function");
    expect(document.activeElement).toBe(input);
    expect(input.readOnly).toBe(true);
    // Busy dialog ignores backdrop close.
    await act(async () => {
      dialog.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, clientX: 2, clientY: 2 }));
      dialog.dispatchEvent(new MouseEvent("click", { bubbles: true, clientX: 2, clientY: 2 }));
    });
    expect(dialog.open).toBe(true);

    await act(async () => rejectCreate(new Error("disk full")));
    await waitFor(() => !!dialog.querySelector(".banner.error"));
    expect(document.activeElement).toBe(input);
    expect(input.readOnly).toBe(false);
  });

  it("releases HTML preview handles when hidden and keeps fullscreen HTML preview active", async () => {
    let registrations = 0;
    const closed: string[] = [];
    await openDesktop((m) => {
      m.handle("desktop_html_preview", () => {
        registrations += 1;
        return { id: `h-${registrations}`, url: `http://127.0.0.1:9999/h-${registrations}/index.html` };
      });
      m.handle("desktop_html_preview_close", ({ id }) => {
        closed.push(String(id));
      });
    });
    await act(async () => button("index.html")!.click());
    await waitFor(() => !!visibleEditor()?.querySelector('iframe[src*="h-1"]'));
    await act(async () => button("Open fullscreen preview", visibleEditor()!)!.click());
    await waitFor(() => !!document.querySelector('dialog.markdown-fullscreen-dialog[open] iframe[src]'));
    await act(async () => button("Close fullscreen preview")!.click());
    await waitFor(() => !document.querySelector("dialog.markdown-fullscreen-dialog[open]"));

    await act(async () => button("Chat")!.click());
    await waitFor(() => closed.length >= registrations);
    const before = registrations;
    await act(async () =>
      document.querySelector<HTMLButtonElement>('.desktop-file-tab-select[title="/home/agent/index.html"]')!.click(),
    );
    await waitFor(() => registrations > before && !!visibleEditor()?.querySelector("iframe[src]"));
  });

  it("navigates the OpenButton menu by keyboard and restores focus on Escape", async () => {
    const mock = installTauri();
    sandboxHandlers(mock, "ready");
    mounted = mountApp(<App />, mock);
    await waitFor(() => !!document.querySelector('[data-sandbox="web"]'));
    const trigger = document.querySelector<HTMLButtonElement>('[data-sandbox="web"] .open-options')!;
    await act(async () => {
      trigger.focus();
      trigger.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true, cancelable: true }));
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
});

describe("desktop async state and focus races", () => {
  it("guards Explorer explicit errors, silent refresh overlap, stale navigation, and superseded create notices", async () => {
    let calls = 0;
    let holdRefresh = false;
    let rejectRefresh!: (failure: Error) => void;
    let holdSilent = false;
    let releaseSilent!: () => void;
    let holdSrc = false;
    let releaseSrc!: () => void;
    let holdRoot = false;
    let releaseRoot!: () => void;

    await openDesktop((mock) => {
      const original = mock.handlers.get("desktop_directory")!;
      mock.handle("desktop_directory", (args) => {
        calls += 1;
        const path = String(args.path);
        if (holdRefresh && path === "/home/agent") {
          holdRefresh = false;
          return new Promise((_resolve, reject) => {
            rejectRefresh = reject;
          });
        }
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
        if (holdRoot && path === "/home/agent") {
          holdRoot = false;
          return new Promise((resolve) => {
            releaseRoot = () => resolve(original(args));
          });
        }
        return original(args);
      });
    });

    // Explicit refresh blocks concurrent focus refresh and retains listing on failure.
    holdRefresh = true;
    await act(async () => button("Refresh folder")!.click());
    await waitFor(() => typeof rejectRefresh === "function");
    const afterRefresh = calls;
    await act(async () => window.dispatchEvent(new Event("focus")));
    await settle(60);
    expect(calls).toBe(afterRefresh);
    await act(async () => rejectRefresh(new Error("refresh denied")));
    await waitFor(() => document.body.textContent?.includes("refresh denied") ?? false);
    expect(button("src")).toBeDefined();

    // Silent refresh does not overlap itself, and stale navigation results are ignored.
    holdSilent = true;
    await act(async () => window.dispatchEvent(new Event("focus")));
    await waitFor(() => typeof releaseSilent === "function");
    const afterSilent = calls;
    await act(async () => window.dispatchEvent(new Event("focus")));
    await settle(60);
    expect(calls).toBe(afterSilent);
    await act(async () => releaseSilent());
    await settle(40);

    const address = document.querySelector<HTMLInputElement>('input[aria-label="Sandbox folder"]')!;
    holdSrc = true;
    await setInput(address, "/home/agent/src");
    await act(async () => button("Go to folder")!.click());
    await waitFor(() => typeof releaseSrc === "function");
    await setInput(address, "/home/agent");
    await act(async () => button("Go to folder")!.click());
    await waitFor(() => !!button("README.md"));
    await act(async () => releaseSrc());
    await settle(60);
    expect(button("app.ts")).toBeUndefined();
    expect(address.value).toBe("/home/agent");

    // Superseded create completion refresh drops its notice.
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
    await settle(60);
    expect(document.body.textContent).not.toContain("Created created.txt.");
  });

  it("ignores stale StrictMode Ports responses, preserves rows on error, and moves focus after remove", async () => {
    const mock = installTauri();
    desktopHandlers(mock);
    const pending: Array<{ resolve: (rows: unknown) => void }> = [];
    let mode: "strict" | "fail" | "rows" = "strict";
    let rows = [
      { host_ip: "127.0.0.1", host_port: 3000, sandbox_port: 80, protocol: "tcp4", active: true, state: "active" },
      { host_ip: "127.0.0.1", host_port: 4000, sandbox_port: 90, protocol: "tcp4", active: true, state: "active" },
    ];
    mock.handle("desktop_ports", ({ binding }: { binding?: { host?: number; remote?: number } }) => {
      if (binding) {
        rows = rows.filter((r) => !(r.host_port === binding.host && r.sandbox_port === binding.remote));
        return rows;
      }
      if (mode === "strict") return new Promise((resolve) => pending.push({ resolve }));
      if (mode === "fail") throw new Error("daemon hiccup");
      return rows;
    });
    mounted = mountApp(
      <StrictMode>
        <Ports name="web" hidden={false} />
      </StrictMode>,
      mock,
    );
    await waitFor(() => pending.length === 2);
    await act(async () => pending[0].resolve([rows[0]]));
    await settle(40);
    expect(document.body.textContent).not.toContain("127.0.0.1:3000");
    await act(async () => pending[1].resolve(rows));
    await waitFor(() => document.querySelectorAll(".desktop-port-row").length === 2);

    // Refresh error keeps existing rows visible.
    mode = "fail";
    await act(async () => button("Refresh ports")!.click());
    await waitFor(() => !!document.querySelector(".banner.error"));
    expect(document.querySelectorAll(".desktop-port-row")).toHaveLength(2);

    // Removing a row moves focus to neighbor, then Refresh button when list empties.
    const firstRemove = document.querySelector<HTMLButtonElement>(".desktop-port-row .btn.danger")!;
    await act(async () => {
      firstRemove.focus();
      firstRemove.click();
    });
    await waitFor(() => document.querySelectorAll(".desktop-port-row").length === 1);
    const remainingRemove = document.querySelector<HTMLButtonElement>(".desktop-port-row .btn.danger")!;
    expect(document.activeElement).toBe(remainingRemove);
    await act(async () => remainingRemove.click());
    await waitFor(() => document.querySelectorAll(".desktop-port-row").length === 0);
    expect(document.activeElement).toBe(button("Refresh ports"));
  });

  it("focuses the active fixed tab when closing a sole inactive file tab, neighbor tab on close, and trigger on guarded rename", async () => {
    await openDesktop();
    await act(async () => button("README.md")!.click());
    await waitFor(() => !!visibleEditor()?.querySelector(".markdown-body h1"));
    await act(async () => button("Chat")!.click());
    const closeSole = button("Close README.md")!;
    await act(async () => {
      closeSole.focus();
      closeSole.click();
    });
    await waitFor(() => !button("Close README.md"));
    expect(document.activeElement).toBe(button("Chat"));

    // Open two tabs: closing first focuses neighbor; guarded rename restores trigger focus.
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
    expect(document.activeElement).toBe(
      document.querySelector<HTMLButtonElement>('.desktop-file-tab-select[title="/home/agent/logo.svg"]'),
    );

    await act(async () => button("README.md")!.click());
    await waitFor(() => !!visibleEditor()?.querySelector(".markdown-body h1"));
    await act(async () => button("Text", visibleEditor()!)!.click());
    await setInput(visibleEditor()!.querySelector<HTMLTextAreaElement>("textarea")!, "draft");
    await openEntryMenu("README.md");
    await act(async () => menuItem("Rename")!.click());
    await waitFor(() => !!visibleEditor()?.textContent?.includes("Save or discard"));
    expect(document.activeElement).toBe(button("Actions for README.md"));
  });

  it("keeps focus inside PropertiesDialog while retrying and after retry fails", async () => {
    let calls = 0;
    let rejectRetry!: (failure: Error) => void;
    await openDesktop((m) => {
      const original = m.handlers.get("desktop_properties")!;
      m.handle("desktop_properties", (args) => {
        if (String(args.path) !== "/home/agent/photo.jpg") return original(args);
        calls += 1;
        if (calls === 1) throw new Error("stat failed");
        return new Promise((_resolve, reject) => {
          rejectRetry = reject;
        });
      });
    });
    await openEntryMenu("photo.jpg");
    await act(async () => menuItem("Properties")!.click());
    await waitFor(() => !!document.querySelector("dialog.desktop-properties-dialog[open]"));
    const dialog = document.querySelector<HTMLDialogElement>("dialog.desktop-properties-dialog[open]")!;
    await waitFor(() => dialog.textContent?.includes("stat failed") ?? false);
    await act(async () => {
      const retry = button("Try again", dialog)!;
      retry.focus();
      retry.click();
    });
    await waitFor(() => typeof rejectRetry === "function");
    expect(dialog.contains(document.activeElement)).toBe(true);
    await act(async () => rejectRetry(new Error("still failed")));
    await waitFor(() => dialog.textContent?.includes("still failed") ?? false);
    expect(document.activeElement).toBe(button("Try again", dialog));
  });
});
