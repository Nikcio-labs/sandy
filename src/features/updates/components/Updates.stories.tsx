import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, waitFor, within } from "storybook/test";
import App from "../../../App";
import type { TauriMock } from "../../../test/tauri-mock";
import { fail, pending, screen } from "../../../test/stories/screen";

export default {
  title: "Windows/Updates",
  tags: ["autodocs"],
  component: App,
  parameters: {
    docs: {
      description: {
        component:
          "Settings Updates card covering an available update, the release-notes changelog dialog, and deterministic download progress.",
      },
    },
  },
} satisfies Meta<typeof App>;

type PlayContext = Parameters<NonNullable<StoryObj<typeof App>["play"]>>[0];

interface UpdateChannel {
  onmessage?: (
    event:
      | { event: "Started"; data: { contentLength: number } }
      | { event: "Progress"; data: { chunkLength: number } }
      | { event: "Finished" },
  ) => void;
}

// The Updates card auto-checks once per app session, and that module flag survives between stories in the same Storybook page. A warm page shows the manual check button instead of an offer, so each story drives whichever state it lands in to the view it documents.
async function ensureUpdateOffer(context: PlayContext) {
  const canvas = within(context.canvasElement.ownerDocument.body);
  const download = () => canvas.queryByRole("button", { name: "Download update" });
  if (download()) return;
  await waitFor(() => {
    if (download()) return;
    const check = canvas.queryByRole<HTMLButtonElement>("button", { name: "Check for updates" });
    if (check && !check.disabled) return;
    throw new Error("Waiting for the update offer or an enabled check button.");
  });
  if (download()) return;
  const check = canvas.queryByRole<HTMLButtonElement>("button", { name: "Check for updates" });
  if (check && !check.disabled) await userEvent.click(check);
  await canvas.findByRole("button", { name: "Download update" });
}

const updatesBase = screen("update", ["Settings"], /Download update|Check for updates/);

async function openUpdate(context: PlayContext) {
  await updatesBase.play?.(context);
  await ensureUpdateOffer(context);
}

export const Update: StoryObj<typeof App> = {
  ...updatesBase,
  name: "Update Available",
  parameters: {
    docs: {
      description: {
        story:
          "Settings Updates card showing Sandy 0.2.0 is available with Download update, See changes, and Not now actions.",
      },
    },
  },
  async play(context) {
    await openUpdate(context);
    const canvas = within(context.canvasElement.ownerDocument.body);
    await expect(await canvas.findByText("Sandy 0.2.0")).toBeVisible();
  },
};

export const Changelog: StoryObj<typeof App> = {
  ...updatesBase,
  parameters: {
    docs: {
      description: {
        story:
          "Changelog dialog opened from the Sandy 0.2.0 update offer, rendering the sanitized release notes.",
      },
    },
  },
  async play(context) {
    await openUpdate(context);
    const canvas = within(context.canvasElement.ownerDocument.body);
    await userEvent.click(await canvas.findByRole("button", { name: "See changes" }));
    const dialog = await canvas.findByRole("dialog");
    await expect(within(dialog).getByText("Changes in Sandy 0.2.0")).toBeTruthy();
    await expect(within(dialog).getByText(/Faster sandbox refreshes/)).toBeTruthy();
  },
};

function configureDownloadProgress(mock: TauriMock) {
  mock.handle("plugin:updater|download_and_install", (args) => {
    const channel = args.onEvent as UpdateChannel | undefined;
    channel?.onmessage?.({ event: "Started", data: { contentLength: 1024 } });
    channel?.onmessage?.({ event: "Progress", data: { chunkLength: 512 } });
    return new Promise<void>(() => {});
  });
}

const downloadProgress = screen(
  "update",
  ["Settings"],
  /Download update|Check for updates/,
  configureDownloadProgress,
);

export const DownloadProgress: StoryObj<typeof App> = {
  ...downloadProgress,
  name: "Download Progress",
  parameters: {
    docs: {
      description: {
        story:
          "Updates card during the Sandy 0.2.0 download, showing the deterministic 50% Downloading label and native Update download progress bar.",
      },
    },
  },
  async play(context) {
    await downloadProgress.play?.(context);
    await ensureUpdateOffer(context);
    const canvas = within(context.canvasElement.ownerDocument.body);
    await userEvent.click(await canvas.findByRole("button", { name: "Download update" }));
    await expect(await canvas.findByText(/Downloading… 50%/)).toBeVisible();
    const bar = await canvas.findByRole("progressbar", { name: "Update download progress" });
    await expect(bar).toHaveAttribute("aria-valuenow", "50");
  },
};

function checkState(configure: (mock: TauriMock) => void, ready: RegExp, description: string) {
  const base = screen("ready", ["Settings"], /You’re running Sandy/, configure, description);
  return {
    ...base,
    async play(context: PlayContext) {
      await base.play?.(context);
      const { canvas, userEvent } = context;
      const check = canvas.queryByRole("button", { name: "Check for updates" });
      if (check) await userEvent.click(check);
      await canvas.findByText(ready);
    },
  };
}

export const Checking = checkState(
  pending("plugin:updater|check"),
  /Checking for updates/,
  "While checking, Sandy announces progress and prevents concurrent checks.",
);
export const CheckFailed = checkState(
  fail("plugin:updater|check", "Network unavailable."),
  /Try again/,
  "A temporary network failure offers retry.",
);
export const Unavailable = checkState(
  fail("plugin:updater|check", "Update endpoint is not allowed."),
  /Updating is not available/,
  "Disallowed update configuration has no retry action.",
);

function downloadState(ready: RegExp, description: string, configure?: (mock: TauriMock) => void) {
  const base = screen(
    "update",
    ["Settings"],
    /Download update|Check for updates/,
    configure,
    description,
  );
  return {
    ...base,
    async play(context: PlayContext) {
      await base.play?.(context);
      await ensureUpdateOffer(context);
      await context.userEvent.click(
        context.canvas.getByRole("button", { name: "Download update" }),
      );
      await context.canvas.findByText(ready, {}, { timeout: 5000 });
    },
  };
}

export const UnknownSize = downloadState(
  /^Downloading…$/,
  "Without a content length the download omits the percentage.",
  pending("plugin:updater|download_and_install"),
);
export const Installing = downloadState(
  /Installing update/,
  "Installation replaces download progress until the installer finishes.",
  (mock) => {
    mock.handle("plugin:updater|download_and_install", ({ onEvent }) => {
      (onEvent as UpdateChannel).onmessage?.({ event: "Finished" });
      return new Promise<never>(() => {});
    });
  },
);
export const Restart = downloadState(
  /Restart now/,
  "Once installation completes, Sandy waits for an explicit restart.",
);
export const DownloadFailed = downloadState(
  /Download interrupted/,
  "An interrupted download returns to a retryable error.",
  fail("plugin:updater|download_and_install", "Download interrupted."),
);
