import type { Meta } from "@storybook/react-vite";
import App from "../../../App";
import { fail, pending, screen } from "../../../test/stories/screen";

export default { title: "Windows/Templates/Library states", component: App } satisfies Meta<
  typeof App
>;

export const Loading = screen(
  "ready",
  ["Templates"],
  /Loading saved templates/,
  pending("list_templates"),
  "The library waits for the template list before reporting an empty result.",
);
export const Empty = screen(
  "ready",
  ["Templates"],
  /A starting point worth keeping/,
  (mock) => {
    mock.handle("list_templates", () => []);
  },
  "An empty library offers creating a template or linking an existing file.",
);
export const NoMatches = screen(
  "ready",
  ["Templates", { fill: /Search templates/, value: "missing" }],
  /No matching templates/,
  undefined,
  "A no-match search keeps the query visible and offers Clear search.",
);
export const Unavailable = screen(
  "ready",
  ["Templates"],
  /Couldn’t load saved templates/,
  fail("list_templates", "Permission denied."),
  "A list failure offers retry without reporting an empty library.",
);
export const FileWarnings = screen(
  "ready",
  ["Templates"],
  /invalid YAML/,
  (mock) => {
    mock.handle("template_warnings", () => ["/home/user/broken.yaml: invalid YAML"]);
  },
  "Unreadable files appear in a disclosure beside readable templates.",
);
export const WarningCheckFailed = screen(
  "ready",
  ["Templates"],
  /Retry file check/,
  fail("template_warnings", "Directory unavailable."),
  "The warning check can be retried independently of the library.",
);
