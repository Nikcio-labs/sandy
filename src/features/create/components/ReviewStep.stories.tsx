import type { Meta } from "@storybook/react-vite";
import App from "../../../App";
import { compact, fail, screen } from "../../../test/stories/screen";

import { create, mcp, review } from "./CreatePage.story-helpers";

export default { title: "Windows/Create/Save and launch", component: App } satisfies Meta<
  typeof App
>;

export const Workspaces = screen(
  "ready",
  [
    ...review,
    "Add main workspace",
    { fill: /Main workspace folder/, value: "/home/user/web" },
    { role: "checkbox", name: /Clone mode/ },
    "Add additional workspace",
    { fill: /Host folder/, value: "/home/user/docs" },
    { fill: /Mount path in sandbox/, value: "/workspace/docs" },
    { role: "checkbox", name: /Read-only/ },
  ],
  /2 workspaces/,
  undefined,
  "A cloned main workspace and an additional read-only folder mounted at a custom path.",
);
export const InvalidName = screen(
  "ready",
  [...mcp, "Review template", { project: "web tools" }],
  /Spaces aren’t allowed/,
  undefined,
  "A template name containing spaces shows inline feedback and blocks both save actions.",
);
export const InvalidSaveLocation = screen(
  "ready",
  [...review, "Advanced", { fill: /Template file path/, value: "relative.yaml" }],
  /Enter an absolute template file path/,
  undefined,
  "A relative save location stays editable in Advanced and prevents submission.",
);
export const SavedYaml = screen(
  "ready",
  [...review, "Save template", { reveal: "Show saved YAML" }],
  /schemaVersion/,
  undefined,
  "The finished panel exposes the saved environment file on request.",
);
export const ConfigureSecrets = screen(
  "ready",
  [
    ...create,
    "Next",
    { role: "radio", name: /^claude\b/ },
    "Choose tools",
    "Choose MCP servers",
    "Review template",
    { project: "agent-tools" },
    "Save & launch",
  ],
  /Anthropic access/,
  undefined,
  "A workload declaring credentials pauses for secret configuration before launch.",
);
export const SaveFailed = screen(
  "ready",
  [...review, "Save template"],
  /Folder unavailable/,
  fail("save_template", "Folder unavailable."),
  "A failed save keeps the project details available for correction.",
);
export const LaunchFailed = {
  ...screen(
    "ready",
    [...review, "Save & launch"],
    /Launch failed/,
    fail("launch_template", "Image unavailable."),
    "After saving, a failed launch keeps the console and retry actions visible at minimum window size.",
  ),
  globals: compact,
};
