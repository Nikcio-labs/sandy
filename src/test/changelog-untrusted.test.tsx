/**
 * Release notes are unsigned manifest metadata: only the downloaded installer
 * is signed, so anyone who can replace the manifest can replace the notes.
 * The dialog therefore labels them as unsigned and renders every link as plain
 * text. An anchor that survives would turn the trusted update surface into a
 * launcher for an attacker-chosen URL, so the dialog must never hand one to
 * the opener.
 */

import { expect, describe, it, beforeAll, afterAll } from "vite-plus/test";
import { act } from "react";
import { ChangelogDialog } from "../features/updates/components/ChangelogDialog";
import { installTauri, mountApp, type Mounted } from "./mount";
import { waitFor } from "./wait";
import type { TauriMock } from "./tauri-mock";

const notes = [
  "## What changed",
  "",
  "[fragment](#fragment)",
  "",
  "[relative](/relative)",
  "",
  "[external](https://sandy-updates.example/patch)",
  "",
  "<https://sandy-updates.example/auto>",
  "",
  '<a href="https://sandy-updates.example/raw">raw anchor</a>',
  "",
  "[unsafe](javascript:alert(1))",
].join("\n");

let tauri: TauriMock;
let mounted: Mounted | null = null;

beforeAll(() => {
  tauri = installTauri();
});

afterAll(() => {
  mounted?.unmount();
});

describe("ChangelogDialog untrusted notes", () => {
  it("labels the notes as unsigned and renders every link as plain text", async () => {
    const opened: string[] = [];
    tauri.handle("plugin:opener|open_url", (args) => {
      opened.push(String(args.url));
    });
    mounted = mountApp(
      <ChangelogDialog version="9.9.9" notes={notes} onClose={() => {}} />,
      tauri,
    );
    await waitFor(() => document.querySelector(".changelog-body h2") !== null);

    expect(document.querySelector(".changelog-body a")).toBeNull();
    expect(document.querySelector(".changelog-body [href]")).toBeNull();
    expect(document.querySelector(".banner")?.textContent).toContain(
      "Unsigned release metadata",
    );
    // The URL text still reaches the user, but nothing can act on it.
    expect(document.querySelector(".changelog-body")?.textContent).toContain(
      "https://sandy-updates.example/auto",
    );

    const body = document.querySelector(".changelog-body")!;
    await act(async () => {
      body.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
      await new Promise((resolve) => setTimeout(resolve, 0));
    });

    expect(opened).toEqual([]);
  });
});
