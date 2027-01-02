import type { Meta } from "@storybook/react-vite";
import App from "../../../App";

import { fail, screen } from "../../../test/stories/screen";

export default { title: "Windows/Settings/Log", component: App } satisfies Meta<typeof App>;

const advanced = ["Settings", /Advanced/];
export const ErrorsOnly = screen(
  "ready",
  [...advanced, { select: { name: /Show/, value: "Errors only" } }],
  /start_sandbox/,
  undefined,
  "The diagnostic filter keeps the failed command and hides successful entries.",
);
export const DiagnosticsFailed = screen(
  "ready",
  advanced,
  /The diagnostic log could not be read/,
  fail("read_debug_log", "Log unavailable."),
  "An unreadable log offers retry without exposing stale content.",
);
