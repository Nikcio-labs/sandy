import type { Meta } from "@storybook/react-vite";
import { StatePill as Pill, StatusPill, type StatusTone } from "./StatePill";
import { frame, select, specimen } from "../../test/stories/specimen";

export default {
  title: "Components/Identity",
  tags: ["autodocs"],
  decorators: [frame],
} satisfies Meta;

export const StatePill = specimen(
  {
    state: "running",
    shape: "pill" as "pill" | "tag",
    tone: "auto" as "auto" | StatusTone,
    label: "",
  },
  [
    "The label strips a leading • or ○ and surrounding whitespace, then capitalizes the first character; an empty result becomes Unknown.",
    "State matching is case-insensitive: running gets the green running tint, stopped stays neutral, and every other value uses inactive styling.",
    "Use StatusPill directly with shape='tag' or explicit tones (neutral, green, sand, red) for non-sandbox status tags such as MCP server authorization.",
    "A text label is always present; the status dot is decorative (aria-hidden) and color only reinforces the label.",
  ],
  ({ state, shape, tone, label }) =>
    shape === "tag" || tone !== "auto" ? (
      <StatusPill shape={shape} tone={tone === "auto" ? "neutral" : tone}>
        {label || state || "Unknown"}
      </StatusPill>
    ) : (
      <Pill state={state} />
    ),
  {
    state: select("running", "stopped", "starting", "stopping", "error", ""),
    shape: select("pill", "tag"),
    tone: select("auto", "neutral", "green", "sand", "red"),
  },
  {
    Running: { state: "running" },
    Stopped: { state: "stopped" },
    Starting: { state: "starting" },
    Error: { state: "error" },
    Unknown: { state: "" },
    "Tag · Authorized": { shape: "tag", tone: "green", label: "Authorized" },
    "Tag · Sign-in needed": { shape: "tag", tone: "sand", label: "Sign-in needed" },
    "Tag · Error": { shape: "tag", tone: "red", label: "Error" },
  },
);
