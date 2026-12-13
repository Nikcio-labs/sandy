import type { Meta } from "@storybook/react-vite";
import App from "../../../App";
import { compact, screen } from "./screen";

export default {
  title: "Windows/Templates",
  component: App,
} satisfies Meta<typeof App>;

const templates = ["Templates", /^Web app/];
export const Templates = screen("ready", ["Templates"], /Scratch/);
export const TemplateInspector = screen("ready", templates, /Environment YAML/);
export const TemplateSource = {
  ...screen("ready", [...templates, "Insert section"], /Published port/),
  name: "YAML Insert Menu",
};
export const Launch = screen("ready", [...templates, "Launch"], /Launch sandbox/);
export const CompactLaunch = {
  ...screen("ready", ["Templates", "Launch Web app"], /Launch sandbox/),
  globals: compact,
  tags: ["compact"],
};
export const CompactTemplate = { ...TemplateInspector, globals: compact, tags: ["compact"] };
export const DeleteTemplate = screen("ready", [...templates, "Delete"], /Delete template/);
export const EditTemplate = screen("ready", [...templates, "Edit"], /Update to v4\.0\.0/);
