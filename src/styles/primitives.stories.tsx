import type { Meta } from "@storybook/react-vite";
import { frame, select, specimen } from "../test/stories/specimen";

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
