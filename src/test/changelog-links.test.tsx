/**
 * Release notes are unsigned manifest metadata, so the changelog dialog has to
 * assume any markdown link can be hostile: every anchor must be intercepted
 * before the webview acts on it, and only absolute http(s) targets may leave
 * for the system browser. A relative, protocol-relative, fragment, or mailto
 * link that keeps its default action replaces the running app window.
 */

import { expect, describe, it, beforeAll, afterAll } from "vite-plus/test";
import { act } from "react";
import { ChangelogDialog } from "../features/updates/components/ChangelogDialog";
import { installTauri, mountApp, type Mounted } from "./mount";
import { waitFor } from "./wait";
import type { TauriMock } from "./tauri-mock";

const notes = [
  "[fragment](#fragment)",
  "[relative](/relative)",
  "[protocol relative](//host/path)",
  "[mail](mailto:someone@example.com)",
  "[empty]()",
  '<a href="">raw empty</a>',
  "[external](https://example.com/release)",
].join("\n\n");

let tauri: TauriMock;
let mounted: Mounted | null = null;

beforeAll(() => {
  tauri = installTauri();
});

afterAll(() => {
  mounted?.unmount();
});

describe("ChangelogDialog link handling", () => {
  it("intercepts every link, including empty hrefs, and only opens absolute http(s) URLs externally", async () => {
    const opened: string[] = [];
    tauri.handle("plugin:opener|open_url", (args) => {
      opened.push(String(args.url));
    });
    mounted = mountApp(
      <ChangelogDialog version="9.9.9" notes={notes} onClose={() => {}} />,
      tauri,
    );
    await waitFor(() => document.querySelector(".changelog-body a") !== null);

    const anchors = [
      ...document.querySelectorAll<HTMLAnchorElement>(".changelog-body a"),
    ];
    expect(anchors.map((anchor) => anchor.getAttribute("href"))).toEqual([
      "#fragment",
      "/relative",
      "//host/path",
      "mailto:someone@example.com",
      "",
      "",
      "https://example.com/release",
    ]);

    const clicks: { href: string | null; defaultPrevented: boolean }[] = [];
    // The component's React handler runs before this document-level listener.
    // Record whether it prevented the click, then stop any surviving default
    // action so a regression fails the assertion instead of reloading the test
    // page through an empty or relative link.
    const stopNavigation = (event: MouseEvent) => {
      const anchor = (event.target as HTMLElement).closest("a");
      if (!anchor) return;
      clicks.push({
        href: anchor.getAttribute("href"),
        defaultPrevented: event.defaultPrevented,
      });
      event.preventDefault();
    };
    document.addEventListener("click", stopNavigation);
    try {
      await act(async () => {
        for (const anchor of anchors) {
          anchor.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
        }
        // openUrl goes through the mocked Tauri IPC bridge; let its microtasks run.
        await new Promise((resolve) => setTimeout(resolve, 0));
      });
    } finally {
      document.removeEventListener("click", stopNavigation);
    }

    expect(clicks).toEqual([
      { href: "#fragment", defaultPrevented: true },
      { href: "/relative", defaultPrevented: true },
      { href: "//host/path", defaultPrevented: true },
      { href: "mailto:someone@example.com", defaultPrevented: true },
      { href: "", defaultPrevented: true },
      { href: "", defaultPrevented: true },
      { href: "https://example.com/release", defaultPrevented: true },
    ]);
    expect(opened).toEqual(["https://example.com/release"]);
  });
});
