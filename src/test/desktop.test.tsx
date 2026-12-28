import { act } from "react";
import { afterEach, expect, it } from "vite-plus/test";
import { Desktop } from "../features/desktop";
import { desktopHandlers } from "./mode/desktop";
import { desktopViewport, installTauri, mountApp, type Mounted } from "./mount";
import { waitFor } from "./wait";

let mounted: Mounted | undefined;
afterEach(() => {
  mounted?.unmount();
  mounted = undefined;
});

const button = (label: string) =>
  [...document.querySelectorAll("button")].find(
    (node) => (node.getAttribute("aria-label") ?? node.textContent) === label,
  );

async function open() {
  await desktopViewport();
  const mock = installTauri();
  desktopHandlers(mock);
  const sandbox = { name: "web", agent: "claude", state: "running", workspaces: [] };
  mounted = mountApp(
    <div className="desktop-dialog appdialog">
      <Desktop sandbox={sandbox} onClose={() => {}} />
    </div>,
    mock,
  );
  await waitFor(() => !!button("src") && !!document.body.textContent?.includes("SSH · web.sbx"));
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
  await act(async () => button("src")!.click());
  await waitFor(() => !!button("app.ts"));
  await act(async () => mock.emit("desktop-drop", "drop-id"));
  await waitFor(() => !!button("upload.txt"));
  await act(async () => button("Toggle explorer")!.click());
  await act(async () => mock.emit("desktop-drop", "hidden"));
  expect(uploads).toEqual([{ name: "web", path: "/home/agent/src", dropId: "drop-id" }]);
});

it("disconnects a late agent attachment and the live shell even after switching tabs", async () => {
  const mock = await open();
  let attach!: (id: string) => void;
  const attachment = new Promise<string>((resolve) => {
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
  await act(async () => button("Chat")!.click());
  await waitFor(() => started === 1);
  await act(async () => button("Terminal")!.click());
  expect(closed).toEqual([]);
  mounted!.unmount();
  mounted = undefined;
  attach("late");
  await waitFor(() => closed.length === 2);
  expect(closed).toContain("late");
});
