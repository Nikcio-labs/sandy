import type { Meta } from "@storybook/react-vite";
import { StatusLine } from "./ActionBar";
import { Progress as Bar, SkeletonRow, Spinner } from "./Progress";
import { frame, select, specimen } from "../../test/stories/specimen";

export default {
  title: "Components/Feedback",
  tags: ["autodocs"],
  decorators: [frame],
} satisfies Meta;

export const Progress = specimen(
  { variant: "determinate", label: "Downloading…", value: 65 },
  [
    "Use a labeled progress bar for a known total. Without a total show a spinner and text; skeleton rows reserve space on first load.",
  ],
  ({ variant, label, value }) => {
    if (variant === "skeleton") return <SkeletonRow />;
    if (variant === "spinner")
      return (
        <StatusLine>
          <Spinner />
          {label}
        </StatusLine>
      );
    return <Bar value={value} max={100} aria-label={label} />;
  },
  {
    variant: select("determinate", "spinner", "skeleton"),
    value: {
      control: { type: "range", min: 0, max: 100 },
      if: { arg: "variant", eq: "determinate" },
    },
    label: { if: { arg: "variant", neq: "skeleton" } },
  },
  {
    Determinate: { variant: "determinate", value: 65, label: "Downloading update…" },
    Complete: { variant: "determinate", value: 100, label: "Download complete" },
    Spinner: { variant: "spinner", label: "Checking for updates…" },
    Skeleton: { variant: "skeleton" },
  },
);
