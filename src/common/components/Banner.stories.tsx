import type { Meta } from "@storybook/react-vite";
import { Banner as Callout, type BannerVariant } from "./Banner";
import { frame, select, specimen } from "../../test/stories/specimen";

export default {
  title: "Components/Feedback",
  tags: ["autodocs"],
  decorators: [frame],
} satisfies Meta;

export const Banner = specimen(
  {
    variant: "notice" as BannerVariant,
    text: "Finish setting up Sandy to create sandboxes.",
  },
  [
    "Use notice for calm inline guidance, note for empty or quiet contextual callouts, inline-error for compact form failures, and error for prominent alerts.",
  ],
  ({ variant, text }) => <Callout variant={variant}>{text}</Callout>,
  { variant: select("notice", "note", "inline-error", "error") },
  {
    Notice: {
      variant: "notice",
      text: "This sandbox is not running. Start it before connecting.",
    },
    Note: {
      variant: "note",
      text: "No providers configured. Add a GitHub repository or a local kit folder to get started.",
    },
    "Inline error": {
      variant: "inline-error",
      text: "Couldn’t load remote versions. Your reference is kept — type one directly or refresh to retry.",
    },
    Error: {
      variant: "error",
      text: "Could not reach the sandbox daemon. Check that Docker is running and try again.",
    },
  },
);
