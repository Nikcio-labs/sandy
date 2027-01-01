import type { Meta } from "@storybook/react-vite";
import { fn } from "storybook/test";
import { Button } from "./Button";
import { Toast, ToastHost, type ToastNotice } from "./Toast";
import { frame, select, specimen } from "../../test/stories/specimen";

export default {
  title: "Components/Feedback",
  tags: ["autodocs"],
  decorators: [frame],
} satisfies Meta;

export const Notification = specimen(
  {
    kind: "success" as ToastNotice["kind"],
    text: "Stopped web.",
    hosted: true,
    visible: true,
    onDismiss: fn(),
  },
  [
    "Success toasts use role=status and error toasts use role=alert.",
    "ToastHost is a polite aria-live and aria-atomic region fixed to the bottom-right in the app.",
    "Notices stay visible until the user dismisses them or a newer notice replaces them.",
    "Dismissal adds .leaving and requests dismissal after the 120ms exit transition; every close button is labeled Dismiss notification.",
  ],
  ({ kind, text, hosted, visible, onDismiss }, update) => {
    const props = {
      notice: { kind, text },
      onDismiss: () => {
        onDismiss();
        update({ visible: false });
      },
    };
    if (!visible)
      return (
        <Button size="small" onClick={() => update({ visible: true })}>
          Show notification
        </Button>
      );
    return hosted ? (
      <div className="relative min-h-[120px] rounded-lg border border-dashed border-line-strong bg-surface p-2.5 [&_.toasts]:absolute [&_.toasts]:inset-[auto_10px_10px_auto] [&_.toasts]:max-w-[calc(100%-20px)]">
        <ToastHost {...props} />
      </div>
    ) : (
      <Toast {...props} />
    );
  },
  { kind: select("success", "error") },
  {
    Success: { kind: "success", text: "Stopped web.", hosted: true },
    Error: { kind: "error", text: "Couldn’t stop web.", hosted: true },
    Standalone: { kind: "success", text: "Template saved.", hosted: false },
    Dismissed: { visible: false },
  },
);
