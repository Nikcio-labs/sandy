import type { Meta } from "@storybook/react-vite";
import { Disclosure as Collapsible } from "./Disclosure";
import { frame, select, specimen } from "../../test/stories/specimen";

export default {
  title: "Components/Feedback",
  tags: ["autodocs"],
  decorators: [frame],
} satisfies Meta;

export const Disclosure = specimen(
  {
    tone: "warning" as "default" | "warning",
    summary: "Template file warnings (2)",
    body: "Some saved files could not be read. Readable templates remain available.",
    open: true,
  },
  [
    "Native disclosure element styled for optional details and sand-tinted warnings.",
  ],
  ({ tone, summary, body, open }) => (
    <Collapsible tone={tone} summary={summary} open={open}>
      <p>{body}</p>
    </Collapsible>
  ),
  { tone: select("default", "warning") },
  {
    Warning: { tone: "warning", open: true },
    Collapsed: { tone: "warning", open: false },
    Default: {
      tone: "default",
      summary: "SSH connection details",
      body: "Host: web.sbx · Port: 2222",
      open: true,
    },
  },
);
