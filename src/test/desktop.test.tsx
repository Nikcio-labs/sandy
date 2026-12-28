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
    (node) => (node.getAttribute("aria-label") ?? node.textContent?.trim()) === label,
  );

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
  await waitFor(() => !!area());
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(
      area(),
      "my draft",
    );
    area()!.dispatchEvent(new Event("input", { bubbles: true }));
  });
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
