import type { Meta } from "@storybook/react-vite";
import { expect, fn, within } from "storybook/test";
import { ErrorBanner } from "../../../common/components/ErrorBanner";
import InfoTip from "../../../common/components/InfoTip";
import { LaunchConsole } from "../../../common/components/LaunchConsole";
import { StatusStrip as Strip } from "../../../common/components/StatusStrip";
import { Toast, ToastHost, type ToastNotice } from "../../../common/components/Toast";
import type { LaunchProgress } from "../../../domain/templates";
import { storyRules } from "../behavior";
import { frame, select, specimen } from "./specimen";

export default {
  title: "Components/Feedback",
  tags: ["autodocs"],
  decorators: [frame],
} satisfies Meta;

const tip = specimen(
  { label: "Shell lets you choose the tools for your environment.", text: "Recommended" },
  storyRules.infoTip,
  ({ label, text }) => (
    <div className="actions">
      <span>{text}</span>
      <InfoTip label={label} />
    </div>
  ),
);
export const InformationTip: typeof tip = {
  ...tip,
  async play({ canvas, canvasElement, args }) {
    const trigger = canvas.getByRole("img", { name: args.label });
    trigger.focus();
    await expect(trigger).toHaveFocus();
    await expect(
      await within(canvasElement.ownerDocument.body).findByText(args.label),
    ).toBeVisible();
  },
};

export const Notice = specimen(
  { text: "Finish setting up Sandy to create sandboxes." },
  ["Use a plain notice for guidance that does not require immediate action."],
  ({ text }) => <div className="banner">{text}</div>,
);

export const Error = specimen(
  {
    title: "Couldn’t refresh your sandboxes.",
    message: "Could not reach the sandbox daemon.",
    role: "alert" as "alert" | "status",
    focusable: false,
    disabled: false,
    actionLabel: "Try again",
    onAction: fn(),
  },
  [
    "Alerts interrupt; status banners announce politely. Make long messages focusable in constrained layouts.",
    "Clear the action label to hide retry. Disabled retry remains focusable and suppresses repeated activation.",
  ],
  ({ message, ...args }) => (
    <ErrorBanner {...args}>
      <p>{message}</p>
    </ErrorBanner>
  ),
  { role: select("alert", "status") },
  {
    Polite: { role: "status", focusable: true, actionLabel: "" },
    Retrying: { disabled: true, actionLabel: "Retrying…" },
  },
);

const strip = specimen(
  {
    message: "Couldn’t refresh your sandboxes.",
    detail: "Could not reach the sandbox daemon. Check that Docker is running and try again.",
    actionLabel: "Try again",
    disabled: false,
    onAction: fn(),
  },
  storyRules.statusStrip,
  ({ message, ...args }) => (
    <div className={message ? "" : "strip-empty-demo"}>
      <Strip {...args}>{message}</Strip>
    </div>
  ),
  undefined,
  {
    "No action": { actionLabel: "" },
    Retrying: { disabled: true, actionLabel: "Retrying…" },
    Empty: { message: "" },
  },
);
export const StatusStrip: typeof strip = {
  ...strip,
  async play({ args, canvas, userEvent }) {
    if (!args.message || !args.actionLabel) return;
    args.onAction.mockClear();
    await userEvent.click(canvas.getByRole("button", { name: args.actionLabel }));
    await expect(args.onAction).toHaveBeenCalledTimes(args.disabled ? 0 : 1);
  },
};

export const Notification = specimen(
  {
    kind: "success" as ToastNotice["kind"],
    text: "Stopped web.",
    hosted: true,
    visible: true,
    onDismiss: fn(),
  },
  storyRules.notifications,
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
        <button className="btn small" type="button" onClick={() => update({ visible: true })}>
          Show notification
        </button>
      );
    return hosted ? (
      <div className="notification-stage">
        <ToastHost {...props} />
      </div>
    ) : (
      <Toast {...props} />
    );
  },
  { kind: select("success", "error") },
);

export const Progress = specimen(
  { variant: "determinate", label: "Downloading…", value: 65 },
  [
    "Use a labeled progress bar for a known total. Without a total show a spinner and text; skeleton rows reserve space on first load.",
  ],
  ({ variant, label, value }) => {
    if (variant === "skeleton")
      return (
        <div className="skeleton" aria-hidden="true">
          <div className="bone face" />
          <div>
            <div className="bone line" />
            <div className="bone line short" />
          </div>
        </div>
      );
    if (variant === "spinner")
      return (
        <div className="statusline" role="status">
          <span className="spinner" aria-hidden="true" />
          {label}
        </div>
      );
    return <progress className="progress-track" value={value} max={100} aria-label={label} />;
  },
  {
    variant: select("determinate", "spinner", "skeleton"),
    value: {
      control: { type: "range", min: 0, max: 100 },
      if: { arg: "variant", eq: "determinate" },
    },
    label: { if: { arg: "variant", neq: "skeleton" } },
  },
);

const phases = {
  preparing: { kind: "preparing" },
  authorizing: { kind: "authorizing" },
  creating: { kind: "creating" },
  starting: { kind: "starting" },
  output: { kind: "output", text: "Starting web…" },
  ready: { kind: "ready" },
  retained: null,
} satisfies Record<LaunchProgress["kind"] | "retained", LaunchProgress | null>;

export const Console = specimen(
  {
    phase: "starting" as keyof typeof phases,
    lines: ["Preparing web", "Starting sandbox…"],
    label: "Launch console output",
    emptyText: "Waiting for sbx output…",
  },
  storyRules.launchConsole,
  ({ phase, ...args }) => <LaunchConsole {...args} phase={phases[phase]} />,
  { phase: select(...Object.keys(phases)) },
  {
    Waiting: { phase: "preparing", lines: [] },
    Output: { phase: "output" },
    Ready: { phase: "ready" },
    Failed: { phase: "retained", lines: ["Image unavailable.", "", "Retrying…"] },
  },
);
