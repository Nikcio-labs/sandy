import type { Meta } from "@storybook/react-vite";
import App from "../../../App";
import { screen } from "../../../test/stories/screen";

export default { title: "Windows/Templates/YAML editor", component: App } satisfies Meta<
  typeof App
>;

const templates = ["Templates", /^Web app/];

export const TemplateSource = {
  ...screen(
    "ready",
    [...templates, "Advanced"],
    /Valid schema/,
    undefined,
    "Template Inspector for Web app with the Advanced YAML sidebar open, showing the schema editor, Valid schema status, and Format, Copy YAML, Revert, and Save YAML controls.",
  ),
  name: "Advanced YAML Sidebar",
};
export const InvalidYaml = screen(
  "ready",
  [...templates, "Advanced", { fill: /Saved YAML for Web app/, value: "invalid: [" }],
  /Unsaved changes/,
  undefined,
  "Invalid YAML exposes schema diagnostics and blocks saving the draft.",
);
export const UnsavedChanges = screen(
  "ready",
  [
    ...templates,
    "Advanced",
    { fill: /Saved YAML for Web app/, value: "name: edited" },
    "Back to Templates",
  ],
  /You have unsaved YAML changes/,
  undefined,
  "Back navigation protects unsaved editor changes with a choice to stay or discard.",
);
