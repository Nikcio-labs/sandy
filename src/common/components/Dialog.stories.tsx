import type { Meta } from "@storybook/react-vite";
import { useState } from "react";
import { expect, waitFor, within } from "storybook/test";
import { ActionGroup } from "./ActionBar";
import { Button } from "./Button";
import {
  Dialog as ModalDialog,
  DialogClose,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "./Dialog";
import Icon from "./Icon";
import { SecretField } from "./SecretInput";
import { frame, select, specimen } from "../../test/stories/specimen";

export default {
  title: "Components/Layout",
  tags: ["autodocs"],
  decorators: [frame],
} satisfies Meta;

type DialogKind = "confirm" | "destructive" | "form" | "info";

function DialogContent({
  title,
  description,
  kind,
  busy,
  floatingClose,
  onClose,
}: {
  title: string;
  description: string;
  kind: DialogKind;
  busy: boolean;
  floatingClose: boolean;
  onClose: () => void;
}) {
  const [value, setValue] = useState("");
  return (
    <>
      {floatingClose ? (
        <>
          <DialogClose floating label="Close dialog" />
          <DialogTitle>{title}</DialogTitle>
        </>
      ) : (
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogClose label="Close dialog" />
        </DialogHeader>
      )}
      <DialogDescription>{description}</DialogDescription>
      {kind === "form" && (
        <SecretField
          label="New value"
          value={value}
          disabled={busy}
          onChange={(event) => setValue(event.target.value)}
        />
      )}
      <DialogFooter>
        {kind !== "info" && (
          <Button disabled={busy} onClick={onClose}>
            Cancel
          </Button>
        )}
        <Button
          variant={kind === "destructive" ? "danger" : "primary"}
          busy={busy}
          onClick={onClose}
        >
          {kind === "destructive" ? (
            <>
              {!busy && <Icon name="trash" size={16} />}
              {busy ? "Removing…" : "Remove sandbox"}
            </>
          ) : kind === "form" ? (
            "Save secret"
          ) : (
            "Done"
          )}
        </Button>
      </DialogFooter>
    </>
  );
}

function DialogPreview({
  title,
  description,
  kind,
  size,
  busy,
  floatingClose,
  closeOnBackdrop,
  isExample,
}: {
  title: string;
  description: string;
  kind: DialogKind;
  size: "default" | "wide";
  busy: boolean;
  floatingClose: boolean;
  closeOnBackdrop: boolean;
  isExample: boolean;
}) {
  const [modalOpen, setModalOpen] = useState(false);
  return (
    <div className="grid gap-4">
      {!isExample && (
        <ActionGroup>
          <Button variant="primary" onClick={() => setModalOpen(true)}>
            Open modal dialog
          </Button>
        </ActionGroup>
      )}
      <ModalDialog inline size={size} busy={busy} closeOnBackdrop={closeOnBackdrop}>
        <DialogContent
          title={title}
          description={description}
          kind={kind}
          busy={busy}
          floatingClose={floatingClose}
          onClose={() => undefined}
        />
      </ModalDialog>
      {!isExample && modalOpen && (
        <ModalDialog
          size={size}
          busy={busy}
          closeOnBackdrop={closeOnBackdrop}
          onClose={() => setModalOpen(false)}
        >
          <DialogContent
            title={title}
            description={description}
            kind={kind}
            busy={busy}
            floatingClose={floatingClose}
            onClose={() => setModalOpen(false)}
          />
        </ModalDialog>
      )}
    </div>
  );
}

const dialogSpecimen = specimen(
  {
    title: "Remove web?",
    description:
      "This permanently deletes the sandbox web and its internal files. Shared folders keep their files.",
    kind: "destructive" as DialogKind,
    size: "default" as "default" | "wide",
    busy: false,
    floatingClose: false,
    closeOnBackdrop: true,
  },
  [
    "Wraps native <dialog> with shared chrome, standard default (560px) and wide (680px) widths, auto-linked title and description IDs, backdrop click dismissal, StrictMode-safe closing, and Escape blocking while busy.",
    "Use DialogHeader, DialogTitle, DialogDescription, DialogClose, and DialogFooter to compose modal workflows.",
  ],
  (args, _update, _id, isExample) => <DialogPreview {...args} isExample={isExample} />,
  { kind: select("confirm", "destructive", "form", "info"), size: select("default", "wide") },
  {
    Confirmation: {
      title: "Connect to web",
      description: "Open your editor and add the SSH server listed below.",
      kind: "confirm",
    },
    Destructive: {
      title: "Remove web?",
      description: "This permanently deletes the sandbox web and its internal files.",
      kind: "destructive",
    },
    Form: {
      title: "Set github token",
      description: "This value replaces what is stored and is never shown again.",
      kind: "form",
    },
    Wide: {
      title: "Custom server",
      description: "Configure a wider multi-column form dialog capped at 680px.",
      kind: "form",
      size: "wide",
    },
    Busy: {
      title: "Removing web…",
      description: "Wait for the command to finish before closing this dialog.",
      kind: "destructive",
      busy: true,
    },
    "Floating close": {
      title: "Changes in Sandy 0.2.0",
      description: "Summary of updates included in this release.",
      kind: "info",
      floatingClose: true,
      closeOnBackdrop: true,
    },
  },
);

export const Dialog: typeof dialogSpecimen = {
  ...dialogSpecimen,
  async play({ canvas, canvasElement, userEvent, args }) {
    if (args.busy) return;
    const playground = within(canvas.getByRole("group", { name: "Playground" }));
    const open = playground.getByRole("button", { name: "Open modal dialog" });
    await userEvent.click(open);
    const firstModal = [...canvasElement.ownerDocument.querySelectorAll("dialog")].find((node) =>
      node.matches(":modal"),
    );
    await expect(firstModal).toBeTruthy();
    await userEvent.click(within(firstModal!).getByRole("button", { name: "Close dialog" }));
    await waitFor(() => expect(firstModal?.isConnected).toBe(false));
    if (!args.closeOnBackdrop) return;
    await userEvent.click(open);
    const secondModal = [...canvasElement.ownerDocument.querySelectorAll("dialog")].find((node) =>
      node.matches(":modal"),
    );
    await expect(secondModal).toBeTruthy();
    secondModal!.dispatchEvent(
      new MouseEvent("pointerdown", { bubbles: true, cancelable: true, clientX: 1, clientY: 1 }),
    );
    secondModal!.dispatchEvent(
      new MouseEvent("click", { bubbles: true, cancelable: true, clientX: 1, clientY: 1 }),
    );
    await waitFor(() => expect(secondModal?.isConnected).toBe(false));
  },
};
