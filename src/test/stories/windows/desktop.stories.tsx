import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, waitFor, within } from "storybook/test";
import App from "../../../App";
import type { TauriMock } from "../../tauri-mock";
import { compact, screen } from "./screen";

export default {
  title: "Windows/Desktop",
  component: App,
  parameters: {
    docs: {
      description: {
        component:
          "In-app Sandy Desktop for running sandboxes: Chat, SSH Terminal, disconnected reconnect view, Explorer with multi-tab Markdown/text/image previews, fullscreen dialogs, file properties with EXIF metadata, delete confirmation, and Ports management.",
      },
    },
  },
} satisfies Meta<typeof App>;

type PlayContext = Parameters<NonNullable<StoryObj<typeof App>["play"]>>[0];
const bodyCanvas = (doc: Document) => within(doc.body);
type Canvas = ReturnType<typeof bodyCanvas>;

const readyDesktop = screen("ready", [], /^experiments$/);

async function expectVisible(query: () => HTMLElement) {
  await waitFor(() => expect(query()).toBeVisible());
}

async function openSandyDesktop(context: PlayContext) {
  await readyDesktop.play?.(context);
  const doc = context.canvasElement.ownerDocument;
  const canvas = bodyCanvas(doc);
  await userEvent.click(await canvas.findByRole("button", { name: "Open options for web" }));
  const menu = await canvas.findByRole("group", { name: "Open with" });
  await userEvent.click(within(menu).getByRole("button", { name: "Sandy Desktop" }));
  await canvas.findByRole("button", { name: /Desktop · web/ });
  return { doc, canvas };
}

function desktopStory(
  description: string,
  run: (context: PlayContext, doc: Document, canvas: Canvas) => Promise<void>,
  configure?: (mock: TauriMock) => void,
): StoryObj<typeof App> {
  return {
    ...screen("ready", [], /^experiments$/, configure, description),
    async play(context) {
      const { doc, canvas } = await openSandyDesktop(context);
      await run(context, doc, canvas);
    },
  };
}

export const Chat: StoryObj<typeof App> = desktopStory(
  "Sandy Desktop opened on the running web sandbox with Explorer visible and the Chat tab active.",
  async (_context, _doc, canvas) => {
    await expectVisible(() => canvas.getByText("Chat · claude"));
    await expectVisible(() => canvas.getByText("F6 to leave"));
    await expectVisible(() => canvas.getByRole("button", { name: "README.md" }));
    await expectVisible(() => canvas.getByRole("button", { name: "src" }));
  },
);

export const CompactChat: StoryObj<typeof App> = {
  ...Chat,
  name: "Compact Chat",
  globals: compact,
  parameters: {
    docs: {
      description: {
        story:
          "Compact-window Sandy Desktop layout on the running web sandbox with Explorer and the Chat console active.",
      },
    },
  },
};

export const Terminal: StoryObj<typeof App> = desktopStory(
  "Sandy Desktop switched to the interactive SSH Terminal tab for web.sbx.",
  async (_context, _doc, canvas) => {
    await userEvent.click(await canvas.findByRole("button", { name: "Terminal" }));
    await expectVisible(() => canvas.getByText("SSH · web.sbx"));
    await expectVisible(() =>
      within(canvas.getByRole("region", { name: "SSH terminal" })).getByText("F6 to leave"),
    );
  },
);

function configureDisconnected(mock: TauriMock) {
  const encoder = new TextEncoder();
  const reads = new Map<string, number>();
  mock.handle("desktop_session", () => ({ id: "disconnected-chat", agent: "claude" }));
  mock.handle("desktop_read", ({ id }) => {
    const key = String(id);
    const count = reads.get(key) ?? 0;
    reads.set(key, count + 1);
    if (count === 0) return encoder.encode("Agent chat (testing mode)\r\n> ").buffer;
    return new ArrayBuffer(0);
  });
}

export const Disconnected: StoryObj<typeof App> = desktopStory(
  "Disconnected Chat console showing the centered recovery view and Reconnect button in place of the terminal screen.",
  async (_context, doc, canvas) => {
    await expectVisible(() => canvas.getByText("Chat disconnected"));
    await expectVisible(() => canvas.getByRole("button", { name: "Reconnect" }));
    const screenEl = doc.querySelector<HTMLElement>(".desktop-screen");
    await expect(screenEl?.hidden).toBe(true);
  },
  configureDisconnected,
);

async function waitForMarkdownReady(doc: Document) {
  await waitFor(() => {
    const editor = [...doc.querySelectorAll<HTMLElement>(".desktop-editor")].find(
      (node) => !node.hidden,
    );
    const mermaid = editor?.querySelector<HTMLImageElement>(".md-mermaid-img")?.getAttribute("src");
    const logo = editor?.querySelector<HTMLImageElement>('img.md-img[alt="Logo"]')?.naturalWidth;
    if (!mermaid || !logo) throw new Error("Waiting for Mermaid diagram and local image.");
  });
}

export const MarkdownPreview: StoryObj<typeof App> = {
  ...desktopStory(
    "Multi-tab Markdown preview showing rendered headings, clickable task checkboxes, syntax/diff highlighting, Mermaid diagrams, resolved local images, footnotes, collapsible details, and opening a relative link in a second tab.",
    async (_context, doc, canvas) => {
      await userEvent.click(await canvas.findByRole("button", { name: "README.md" }));
      await canvas.findByRole("heading", { name: "Web" });
      await waitForMarkdownReady(doc);

      await userEvent.click(await canvas.findByRole("link", { name: "app.ts" }));
      await expectVisible(() => canvas.getByRole("button", { name: "Close app.ts" }));

      const tabs = within(doc.querySelector<HTMLElement>(".desktop-file-tabs")!);
      await userEvent.click(await tabs.findByRole("button", { name: "README.md" }));
      await waitForMarkdownReady(doc);

      const checkboxes = await canvas.findAllByRole("checkbox");
      await expect(checkboxes).toHaveLength(2);
      await expect(checkboxes[1]).toHaveAttribute("aria-checked", "false");
      await userEvent.click(checkboxes[1]);
      await waitFor(() => {
        const updated = canvas.getAllByRole("checkbox");
        if (updated[1]?.getAttribute("aria-checked") !== "true") {
          throw new Error("Waiting for task checkbox to toggle.");
        }
      });
      await expectVisible(() => tabs.getByRole("button", { name: "README.md •" }));
    },
  ),
  name: "Markdown Preview",
};

export const MarkdownFullscreen: StoryObj<typeof App> = {
  ...desktopStory(
    "Full-width Markdown preview opened inside the fullscreen modal dialog with toolbar controls and backdrop click-to-close.",
    async (_context, doc, canvas) => {
      await userEvent.click(await canvas.findByRole("button", { name: "README.md" }));
      await canvas.findByRole("heading", { name: "Web" });
      await waitForMarkdownReady(doc);
      await userEvent.click(await canvas.findByRole("button", { name: "Open fullscreen preview" }));
      const dialog = doc.querySelector<HTMLDialogElement>("dialog.markdown-fullscreen-dialog[open]");
      await expect(dialog).toBeTruthy();
      await expectVisible(() => within(dialog!).getByRole("heading", { name: "Web" }));
    },
  ),
  name: "Markdown Fullscreen",
};

export const TextEditor: StoryObj<typeof App> = {
  ...desktopStory(
    "Markdown file switched to Text mode with an unsaved edit enabling Save and Discard and marking the tab with a dirty dot.",
    async (_context, doc, canvas) => {
      await userEvent.click(await canvas.findByRole("button", { name: "README.md" }));
      await canvas.findByRole("heading", { name: "Web" });
      const modeSwitch = within(await canvas.findByRole("group", { name: "Markdown view" }));
      await userEvent.click(modeSwitch.getByRole("button", { name: "Text" }));
      const editor = await canvas.findByLabelText("File contents");
      await userEvent.type(editor, "\nEdited in Storybook");
      await expect(await canvas.findByRole("button", { name: "Save" })).toBeEnabled();
      await expectVisible(() => canvas.getByRole("button", { name: "Discard" }));
      const tabs = within(doc.querySelector<HTMLElement>(".desktop-file-tabs")!);
      await expectVisible(() => tabs.getByRole("button", { name: "README.md •" }));
    },
  ),
  name: "Text Editor",
};

export const ImageFullscreen: StoryObj<typeof App> = {
  ...desktopStory(
    "Image file opened in its own tab and expanded into the fullscreen modal preview dialog.",
    async (_context, doc, canvas) => {
      await userEvent.click(await canvas.findByRole("button", { name: "logo.svg" }));
      await waitFor(() => {
        const img = doc.querySelector<HTMLImageElement>('.desktop-editor img[alt="logo.svg"]');
        if (!img?.naturalWidth) throw new Error("Waiting for logo.svg preview.");
      });
      await userEvent.click(await canvas.findByRole("button", { name: "Open fullscreen preview" }));
      const dialog = doc.querySelector<HTMLDialogElement>("dialog.markdown-fullscreen-dialog[open]");
      await expect(dialog).toBeTruthy();
      await expect(dialog?.querySelector('img[alt="logo.svg"]')).toBeTruthy();
    },
  ),
  name: "Image Fullscreen",
};

export const HtmlPreview: StoryObj<typeof App> = {
  ...desktopStory(
    "HTML file opened in its own tab inside an isolated sandbox=\"allow-scripts\" iframe with HTML view mode switch and fullscreen preview.",
    async (_context, doc, canvas) => {
      await userEvent.click(await canvas.findByRole("button", { name: "index.html" }));
      const frame = await waitFor(() => {
        const node = doc.querySelector<HTMLIFrameElement>(".desktop-editor iframe.html-preview-frame");
        if (!node) throw new Error("Waiting for isolated HTML preview iframe.");
        return node;
      });
      await expect(frame.getAttribute("sandbox")).toBe("allow-scripts");
      await expect(frame.getAttribute("referrerpolicy")).toBe("no-referrer");
      await expect(frame.getAttribute("allow")).toBe("");
      await waitFor(() => {
        if (!frame.getAttribute("srcdoc")?.includes("data:image/svg+xml;base64,")) {
          throw new Error("Waiting for resolved local image in HTML preview.");
        }
      });
      await expectVisible(() => canvas.getByRole("group", { name: "HTML view" }));
      await expectVisible(() => canvas.getByRole("button", { name: "Open fullscreen preview" }));
    },
  ),
  name: "HTML Preview",
};

async function openEntryAction(
  doc: Document,
  canvas: Canvas,
  entry: string,
  action: string,
) {
  await userEvent.click(await canvas.findByRole("button", { name: `Actions for ${entry}` }));
  await userEvent.click(await canvas.findByRole("menuitem", { name: action }));
  return doc;
}

export const FileProperties: StoryObj<typeof App> = {
  ...desktopStory(
    "Properties dialog for photo.jpg displaying general metadata, image dimensions, and extracted EXIF fields.",
    async (_context, doc, canvas) => {
      await openEntryAction(doc, canvas, "photo.jpg", "Properties");
      const dialog = await waitFor(() => {
        const node = doc.querySelector<HTMLDialogElement>("dialog.desktop-properties-dialog[open]");
        if (!node || !node.textContent?.includes("Fujifilm X100V")) {
          throw new Error("Waiting for image EXIF properties.");
        }
        return node;
      });
      await expect(dialog.textContent).toContain("4032 × 3024 px");
      await expect(dialog.textContent).toContain("1/250 s");
    },
  ),
  name: "File Properties",
};

export const DeleteConfirm: StoryObj<typeof App> = {
  ...desktopStory(
    "Confirmed delete dialog for README.md warning that deletion is permanent and affects host-shared folders.",
    async (_context, doc, canvas) => {
      await openEntryAction(doc, canvas, "README.md", "Delete");
      const dialog = await waitFor(() => {
        const node = doc.querySelector<HTMLDialogElement>("dialog[open]");
        if (!node?.textContent?.includes("permanently deletes")) {
          throw new Error("Waiting for delete confirmation dialog.");
        }
        return node;
      });
      await expectVisible(() => within(dialog).getByRole("button", { name: "Delete file" }));
    },
  ),
  name: "Delete Confirmation",
};

export const Ports: StoryObj<typeof App> = desktopStory(
  "Ports pane after publishing 127.0.0.1:8080 → 8080/tcp4, showing the active state badge, Copy and per-row Remove controls, and toast notification.",
  async (_context, _doc, canvas) => {
    await userEvent.click(await canvas.findByRole("button", { name: "Ports" }));
    await canvas.findByText(/No published ports yet\./);
    await userEvent.type(await canvas.findByLabelText("Sandbox port"), "8080");
    await userEvent.click(await canvas.findByRole("button", { name: "Publish port" }));
    await expectVisible(() => canvas.getByText("127.0.0.1:8080 → 8080/tcp4"));
    await expectVisible(() => canvas.getByText("active"));
    await expectVisible(() =>
      canvas.getByRole("button", { name: /Remove port mapping 127\.0\.0\.1:8080/ }),
    );
    await expectVisible(() => canvas.getByText("Published 127.0.0.1:8080 → 8080/tcp4"));
  },
);
