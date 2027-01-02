import type { Meta } from "@storybook/react-vite";
import App from "../../../App";
import { screen } from "../../../test/stories/screen";

export default {
  title: "Windows/Templates",
  tags: ["autodocs"],
  component: App,
  parameters: {
    docs: {
      description: {
        component:
          "Saved templates library with the template inspector, Advanced YAML sidebar, launch pane, edit flow, and delete confirmation.",
      },
    },
  },
} satisfies Meta<typeof App>;

const templates = ["Templates", /^Web app/];
export const Templates = screen(
  "ready",
  ["Templates"],
  /Scratch/,
  undefined,
  "Templates library listing the saved Web app and Scratch templates with their agent, workspace, and row actions.",
);
export const TemplateInspector = screen(
  "ready",
  templates,
  /^Launch$/,
  undefined,
  "Template Inspector open for the Web app template, showing its workspace, MCP servers, kits, template file path, and Advanced, Edit, Launch, and Delete actions.",
);
export const EditTemplate = screen(
  "ready",
  [...templates, "Edit"],
  /Update to v4\.0\.0/,
  undefined,
  "Create wizard editing the Web app template, opening on Choose tools with the saved agent and mixins prefilled and version pickers offering Update to v4.0.0.",
);
export const DeleteTemplate = screen(
  "ready",
  [...templates, "Delete"],
  /Delete template/,
  undefined,
  "Delete confirmation dialog for the Web app template, warning that the saved template file is permanently removed while existing sandboxes keep working.",
);
export const LocalFile = screen(
  "ready",
  ["Templates", "Add local file", /^local-app/],
  /Remove from library/,
  undefined,
  "Linked files keep relative paths and are edited externally.",
);
export const Unlink = screen(
  "ready",
  ["Templates", "Add local file", /^local-app/, "Remove"],
  /Remove local-app/,
  undefined,
  "Unlinking leaves the original environment file on disk.",
);
