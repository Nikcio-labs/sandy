import type { Meta } from "@storybook/react-vite";
import App from "../../../App";

import { screen, type Action } from "../../../test/stories/screen";

export default { title: "Windows/MCP servers/Template integration", component: App } satisfies Meta<
  typeof App
>;

const templateMcp: Action[] = [
  "Templates",
  "Create template",
  "Next",
  { role: "radio", name: /^shell\b/ },
  "Choose tools",
  "Choose MCP servers",
];
export const TemplateCatalog = screen(
  "ready",
  [...templateMcp, "Browse catalog"],
  /MCP catalog/,
  undefined,
  "Create wizard's MCP servers step with the catalog dialog open for browsing and adding a saved server to a new template.",
);
export const TemplateSelection = screen(
  "ready",
  [...templateMcp, "Browse catalog", /^Sentry/, "Add & select", { scrollTo: "sentry" }],
  /1 selected/,
  undefined,
  "Create wizard's MCP servers step after adding Sentry from the catalog, showing one selected server and the new sentry registration card.",
);
