import type { Meta } from "@storybook/react-vite";
import { LaunchConsole } from "./LaunchConsole";
import type { LaunchProgress } from "../../domain/templates";
import { frame, select, specimen } from "../../test/stories/specimen";

export default {
  title: "Components/Feedback",
  tags: ["autodocs"],
  decorators: [frame],
} satisfies Meta;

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
  [
    "The output block is a focusable role=log with an accessible label; the phase line is role=status, hidden for output or null phases, and shows a spinner in every rendered non-ready phase.",
    "Each line strips ANSI CSI and OSC escapes, keeps the final non-empty frame of carriage-return progress, removes control and bidi characters, and middle-truncates lines longer than 4096 characters with an ellipsis.",
    "Streamed output is batched (30ms) into a bounded buffer that keeps the newest 1000 lines.",
    'The console auto-follows the tail with scrollIntoView({ block: "nearest" }) to keep output in view without intentionally scrolling the page.',
    "Retries keep earlier output above a blank separator, and stale callbacks from an older attempt are ignored.",
  ],
  ({ phase, ...args }) => <LaunchConsole {...args} phase={phases[phase]} />,
  { phase: select(...Object.keys(phases)) },
  {
    Waiting: { phase: "preparing", lines: [] },
    Output: { phase: "output" },
    Ready: { phase: "ready" },
    Failed: { phase: "retained", lines: ["Image unavailable.", "", "Retrying…"] },
  },
);
