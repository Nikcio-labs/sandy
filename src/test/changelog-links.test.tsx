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
  it("intercepts every link and only opens absolute http(s) URLs externally", async () => {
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
      "https://example.com/release",
    ]);

    const clicks = await act(async () => {
      const results = anchors.map((anchor) => {
        const event = new MouseEvent("click", { bubbles: true, cancelable: true });
        anchor.dispatchEvent(event);
        return { href: anchor.getAttribute("href"), defaultPrevented: event.defaultPrevented };
      });
      // openUrl goes through the mocked Tauri IPC bridge; let its microtasks run.
      await new Promise((resolve) => setTimeout(resolve, 0));
      return results;
    });

    expect(clicks.map((click) => click.defaultPrevented)).toEqual([
      true,
      true,
      true,
      true,
      true,
    ]);
    expect(opened).toEqual(["https://example.com/release"]);
  });
});
