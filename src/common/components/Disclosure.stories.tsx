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
    tone: "warning" as "default" | "warning" | "panel",
    summary: "Template file warnings (2)",
    meta: "2 settings",
    body: "Some saved files could not be read. Readable templates remain available.",
    open: true,
  },
  [
    "Native disclosure element styled for optional details, sand-tinted warnings, and collapsible panel sections.",
  ],
  ({ tone, summary, meta, body, open }) => (
    <Collapsible tone={tone} summary={summary} meta={tone === "panel" ? meta : undefined} open={open}>
      {tone === "panel" ? (
        <div className="p-4 text-body-sm text-muted">
          <p className="m-0">{body}</p>
        </div>
      ) : (
        <p>{body}</p>
      )}
    </Collapsible>
  ),
  {
    tone: select("default", "warning", "panel"),
    meta: { if: { arg: "tone", eq: "panel" } },
  },
  {
    Warning: { tone: "warning", open: true },
    Collapsed: { tone: "warning", open: false },
    Panel: {
      tone: "panel",
      summary: "GitHub provider settings",
      meta: "2 settings",
      body: "Configure authentication and release lookup behavior for this provider.",
      open: true,
    },
    "Panel (collapsed)": {
      tone: "panel",
      summary: "GitHub provider settings",
      meta: "2 settings",
      body: "Configure authentication and release lookup behavior for this provider.",
      open: false,
    },
    Default: {
      tone: "default",
      summary: "SSH connection details",
      body: "Host: web.sbx · Port: 2222",
      open: true,
    },
  },
);
