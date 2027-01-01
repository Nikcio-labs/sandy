import type { Meta } from "@storybook/react-vite";
import App from "../../../App";
import { compact, fail, pending, screen } from "./screen";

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
export const Resume = screen(
  "ready",
  ["Templates", "Launch Web app", { fill: /Sandbox name/, value: "web" }],
  /Resume web/,
  undefined,
  "A matching sandbox name locks workspace choices and skips secret setup.",
);
export const MountlessLaunch = screen(
  "ready",
  ["Templates", "Launch Scratch"],
  /^Launch sandbox$/,
  undefined,
  "A mountless template has no workspace override or credential step.",
);
export const Launched = screen(
  "ready",
  ["Templates", "Launch Scratch", "Launch sandbox"],
  /View sandbox/,
  undefined,
  "A completed launch keeps the console open until the user chooses the dashboard handoff.",
);
export const LaunchFailed = screen(
  "ready",
  ["Templates", "Launch Scratch", "Launch sandbox"],
  /Retry launch/,
  fail("launch_template", "Image unavailable."),
  "Launch failure keeps the last attempt visible and offers retry.",
);
