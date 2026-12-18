import type { Meta } from "@storybook/react-vite";
import App from "../../../App";
import { compact, screen } from "./screen";

export default {
  title: "Windows/Templates",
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
export const Launch = screen(
  "ready",
  [...templates, "Launch"],
  /Continue to secrets/,
  undefined,
  "Launch pane for the Web app template with the suggested sandbox name, workspace folder, MCP servers, and Continue to secrets action.",
);
export const LaunchSecrets = screen(
  "ready",
  [...templates, "Launch", "Continue to secrets"],
  /Anthropic access/,
  undefined,
  "Secrets step for the Web app launch listing the required Anthropic access secret before the sandbox is created.",
);
export const CompactLaunch = {
  ...screen(
    "ready",
    ["Templates", "Launch Web app"],
    /Continue to secrets/,
    undefined,
    "Compact-window launch pane for the Web app template, showing the launch form and pinned Continue to secrets action.",
  ),
  globals: compact,
};
export const CompactTemplate = {
  ...TemplateInspector,
  globals: compact,
  parameters: {
    docs: {
      description: {
        story:
          "Compact-window Template Inspector for Web app, showing the pinned header, workspace overview, and Advanced, Edit, Launch, and Delete actions.",
      },
    },
  },
};
export const DeleteTemplate = screen(
  "ready",
  [...templates, "Delete"],
  /Delete template/,
  undefined,
  "Delete confirmation dialog for the Web app template, warning that the saved template file is permanently removed while existing sandboxes keep working.",
);
export const EditTemplate = screen(
  "ready",
  [...templates, "Edit"],
  /Update to v4\.0\.0/,
  undefined,
  "Create wizard editing the Web app template, opening on Choose tools with the saved agent and mixins prefilled and version pickers offering Update to v4.0.0.",
);
