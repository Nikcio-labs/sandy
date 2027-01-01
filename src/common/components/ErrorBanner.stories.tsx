import type { Meta } from "@storybook/react-vite";
import { fn } from "storybook/test";
import { ErrorBanner } from "./ErrorBanner";
import { frame, select, specimen } from "../../test/stories/specimen";

export default {
  title: "Components/Feedback",
  tags: ["autodocs"],
  decorators: [frame],
} satisfies Meta;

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
    "No action": { actionLabel: "" },
    Polite: { role: "status", focusable: true, actionLabel: "" },
    Retrying: { disabled: true, actionLabel: "Retrying…" },
  },
);
