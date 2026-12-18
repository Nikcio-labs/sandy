import { afterEach, describe, expect, it } from "vite-plus/test";
import { defaultHandlers } from "./fixtures";
import { mcpHandlers } from "./mcp";
import { installTauriMock } from "./tauri-mock";
import { settle } from "./wait";

const installWindowMock = (label: string) => {
  const mock = installTauriMock(label);
  for (const [command, handler] of Object.entries(defaultHandlers)) mock.handle(command, handler);
  mcpHandlers(mock);
  return mock;
};

afterEach(() => {
  document.documentElement.classList.remove("splash-window-root");
  document.body.replaceChildren();
});

describe("window entry", () => {
  it("makes the splash root transparent before rendering and keeps other windows opaque", async () => {
    installWindowMock("splash");
    const host = document.createElement("div");
    host.id = "root";
    document.body.replaceChildren(host);

    let classAtFirstRootMutation: string | null = null;
    const observer = new MutationObserver(() => {
      if (host.childElementCount > 0 && classAtFirstRootMutation === null) {
        classAtFirstRootMutation = document.documentElement.className;
      }
    });
    observer.observe(host, { childList: true });

    const { renderWindow } = await import("../main");
    await settle(100);
    observer.disconnect();

    expect(host.querySelector('[role="status"]')?.textContent).toContain("Getting Sandy ready…");
    expect(classAtFirstRootMutation).toContain("splash-window-root");
    expect(getComputedStyle(document.body).backgroundColor).toBe("rgba(0, 0, 0, 0)");

    installWindowMock("main");
    renderWindow("main");
    expect(document.documentElement.classList.contains("splash-window-root")).toBe(false);
    await settle(100);
    expect(getComputedStyle(document.body).backgroundColor).toBe("rgb(250, 249, 246)");
  });
});
