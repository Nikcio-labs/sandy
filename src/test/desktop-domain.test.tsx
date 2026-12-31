import { act } from "react";
import { afterEach, describe, expect, it } from "vite-plus/test";
import { parseMarkdownDocument } from "../common/lib/markdown";
import { connect, folder, formatHostAddress, ports } from "../domain/desktop";
import ConnectDialog from "../features/connect/components/ConnectDialog";
import { FilePreview } from "../features/desktop/FilePreview";
import { ChangelogDialog } from "../features/updates/components/ChangelogDialog";
import { desktopHandlers } from "./mode/desktop";
import { desktopViewport, installTauri, mountApp, type Mounted } from "./mount";
import { waitFor } from "./wait";

let mounted: Mounted | undefined;
afterEach(() => {
  mounted?.unmount();
  mounted = undefined;
});

function bodyOf(html: string): HTMLElement {
  return new DOMParser().parseFromString(html, "text/html").body;
}

describe("domain/desktop helpers", () => {
  it("formats host addresses for IPv4, IPv6, bracketed IPv6 and null ports", () => {
    expect(formatHostAddress("127.0.0.1", 8080)).toBe("127.0.0.1:8080");
    expect(formatHostAddress("::1", 8080)).toBe("[::1]:8080");
    expect(formatHostAddress("2001:db8::1", 443)).toBe("[2001:db8::1]:443");
    expect(formatHostAddress("[::1]", 8080)).toBe("[::1]:8080");
    expect(formatHostAddress(null, 8080)).toBe("127.0.0.1:8080");
    expect(formatHostAddress("", 8080)).toBe("127.0.0.1:8080");
    expect(formatHostAddress("::1", null)).toBeNull();
    expect(formatHostAddress(null, null)).toBeNull();
    expect(formatHostAddress("127.0.0.1", 0)).toBe("127.0.0.1:0");
  });

  it("maps published ports with unique ids and forwards bindings", async () => {
    const mock = installTauri();
    let seen: unknown;
    mock.handle("desktop_ports", ({ name, binding }) => {
      seen = { name, binding };
      return [
        { host_ip: "127.0.0.1", host_port: 8080, sandbox_port: 80, protocol: "tcp4", active: true, state: "active" },
        { host_ip: "::1", host_port: 9090, sandbox_port: 90, protocol: "tcp6", active: false, state: null },
        { host_ip: null, host_port: null, sandbox_port: 3000, protocol: "tcp", active: true, state: null },
      ];
    });
    const rows = await ports("web", {
      hostIp: "127.0.0.1",
      host: 8080,
      remote: 80,
      protocol: "tcp4",
      publish: true,
    });
    expect(seen).toEqual({
      name: "web",
      binding: { host_ip: "127.0.0.1", host: 8080, remote: 80, protocol: "tcp4", publish: true },
    });
    expect(rows.map((row) => row.address)).toEqual(["127.0.0.1:8080", "[::1]:9090", null]);
    expect(new Set(rows.map((row) => row.id)).size).toBe(rows.length);
  });

  it("joins folder roots without double slashes", async () => {
    const mock = installTauri();
    mock.handle("desktop_directory", ({ path }) =>
      path === "/"
        ? { path: "/", entries: [{ name: "etc", directory: true }, { name: "a", directory: false }] }
        : { path: String(path), entries: [] },
    );
    const root = await folder("web", "/");
    expect(root.entries.map((entry) => entry.path)).toEqual(["/etc", "/a"]);
    expect((await folder("web", "/home/agent")).path).toBe("/home/agent");
  });

  it("serializes writes/resizes/close and does not poison the chain on a failed control", async () => {
    const mock = installTauri();
    const calls: unknown[] = [];
    let releaseWrite: (() => void) | undefined;
    mock.handle("desktop_session", () => ({ id: "s1", agent: null }));
    mock.handle("desktop_control", async ({ action }) => {
      calls.push(action);
      if (typeof action === "object" && action && "input" in action) {
        if (action.input === "a") {
          await new Promise<void>((resolve) => {
            releaseWrite = resolve;
          });
        } else if (action.input === "bad") {
          throw new Error("transient control failure");
        }
      }
    });
    const session = await connect("web", false, 80, 24);
    const write = session.write("a");
    const resize = session.resize(100, 30);
    const closePromise = session.close();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(calls).toEqual([{ input: "a" }]);
    releaseWrite?.();
    await Promise.all([write, resize, closePromise]);
    expect(calls).toEqual([{ input: "a" }, { resize: { cols: 100, rows: 30 } }, "close"]);

    await expect(session.write("bad")).rejects.toThrow("transient control failure");
    await expect(session.write("good")).resolves.toBeUndefined();
    expect(calls.slice(-2)).toEqual([{ input: "bad" }, { input: "good" }]);
  });
});

describe("FilePreview fullscreen save integration", () => {
  it("Ctrl+S in the fullscreen dialog invokes save once", async () => {
    await desktopViewport();
    const mock = installTauri();
    desktopHandlers(mock);
    const saves: unknown[] = [];
    const originalSave = mock.handlers.get("desktop_save")!;
    mock.handle("desktop_save", (args) => {
      saves.push(args);
      return originalSave(args);
    });
    mounted = mountApp(
      <FilePreview
        name="web"
        path="/home/agent/README.md"
        cache={new Map()}
        hidden={false}
        running
        message={false}
        onOpenFile={() => {}}
        onDirty={() => {}}
      />,
      mock,
    );
    await waitFor(() => document.querySelector(".markdown-body h1") !== null);
    await act(async () => document.querySelector<HTMLElement>("#md-task-1")!.click());
    await act(async () => {
      document
        .querySelector<HTMLButtonElement>('button[aria-label="Open fullscreen preview"]')!
        .click();
    });
    await waitFor(() => document.querySelector("dialog.markdown-fullscreen-dialog[open]") !== null);
    const dialog = document.querySelector<HTMLDialogElement>("dialog.markdown-fullscreen-dialog[open]")!;
    await act(async () => {
      dialog.dispatchEvent(
        new KeyboardEvent("keydown", { key: "s", code: "KeyS", ctrlKey: true, bubbles: true, cancelable: true }),
      );
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
    expect(saves).toHaveLength(1);
  });
});

describe("dialog backdrop close integration", () => {
  async function assertBackdropBehavior(dialog: HTMLDialogElement, closedCount: () => number) {
    const inner = dialog.querySelector("h2")!;
    // Inside click stays open.
    await act(async () => {
      inner.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, clientX: 200, clientY: 200 }));
      inner.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, clientX: 200, clientY: 200 }));
    });
    expect(dialog.open).toBe(true);
    // Inside-to-backdrop drag stays open.
    await act(async () => {
      inner.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, clientX: 200, clientY: 200 }));
      dialog.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, clientX: 2, clientY: 2 }));
    });
    expect(dialog.open).toBe(true);
    // Direct backdrop click closes.
    await act(async () => {
      dialog.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, clientX: 2, clientY: 2 }));
      dialog.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, clientX: 2, clientY: 2 }));
    });
    await waitFor(() => !dialog.open && closedCount() === 1);
  }

  it("closes ChangelogDialog on backdrop click but not on inside click or inside-to-backdrop drag", async () => {
    await desktopViewport();
    let closed = 0;
    mounted = mountApp(
      <ChangelogDialog version="1.0.0" notes={"# Notes\n\nBody"} onClose={() => (closed += 1)} />,
      installTauri(),
    );
    await waitFor(() => document.querySelector("dialog.changelog-dialog[open]") !== null);
    await assertBackdropBehavior(
      document.querySelector<HTMLDialogElement>("dialog.changelog-dialog[open]")!,
      () => closed,
    );
  });

  it("closes ConnectDialog on backdrop click but not drags from inside", async () => {
    await desktopViewport();
    const tauri = installTauri();
    tauri.handle("connection_info", () => ({ host: "web.sbx", command: "ssh web.sbx" }));
    let closed = 0;
    const sandbox = {
      name: "web",
      state: "running",
      agent: "claude",
      workspaces: ["/home/agent"],
    } as unknown as Parameters<typeof ConnectDialog>[0]["sandbox"];
    mounted = mountApp(<ConnectDialog sandbox={sandbox} onClose={() => (closed += 1)} />, tauri);
    await waitFor(() => document.querySelector("dialog.connect-dialog[open]") !== null);
    await assertBackdropBehavior(
      document.querySelector<HTMLDialogElement>("dialog.connect-dialog[open]")!,
      () => closed,
    );
  });
});

describe("testing mode desktop fixture", () => {
  it("serves README footnote/details fixtures", async () => {
    await desktopViewport();
    const mock = installTauri();
    desktopHandlers(mock);
    const dir = await folder("web", "/home/agent");
    expect(dir.entries.map((entry) => entry.name)).toContain("README.md");
    const parsed = parseMarkdownDocument(
      "# Web\n\nText[^note].\n\n<details>\n<summary>Advanced notes</summary>\nInner **collapsible** content.\n</details>\n\n[^note]: Footnote details.",
      { basePath: "/home/agent/README.md" },
    );
    const html = parsed.segments.map((s) => (s.kind === "html" ? s.html : "")).join("");
    expect(bodyOf(html).querySelector(".md-fnref")).not.toBeNull();
    expect(bodyOf(html).querySelector("details")).not.toBeNull();
  });
});
