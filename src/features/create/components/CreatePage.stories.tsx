import type { Meta } from "@storybook/react-vite";
import App from "../../../App";
import { screen } from "../../../test/stories/screen";

import { create, mixins, mcp, review } from "./CreatePage.story-helpers";

export default {
  title: "Windows/Create",
  tags: ["autodocs"],
  component: App,
  parameters: {
    docs: {
      description: {
        component:
          "Guided sandbox and template creation wizard covering provider discovery, agent choice, tools and mixins, MCP servers, review, saving, and launch.",
      },
    },
  },
} satisfies Meta<typeof App>;

export const Discovery = screen(
  "ready",
  create,
  /nikcio\/docker-sandboxing/,
  undefined,
  "Create wizard's Providers step with the synthetic GitHub kit provider enabled and Next available to discover its kits.",
);
export const Agents = screen(
  "ready",
  [...create, "Next"],
  /Recommended/,
  undefined,
  "Create wizard's Agent step after provider discovery, showing built-in agents and workloads with shell marked Recommended.",
);
export const Mixins = screen(
  "ready",
  [
    ...mixins,
    { role: "checkbox", name: /^Rust \/ cargo/ },
    { role: "checkbox", name: /^GitHub git identity/ },
  ],
  /nodeVersion: lts/,
  undefined,
  "Create wizard's Tools step with shell selected and Node.js / PNPM, Rust / cargo, and GitHub git identity mixins chosen, showing the minimized Node.js / PNPM settings summary.",
);
export const McpServers = {
  ...screen(
    "ready",
    mcp,
    /notion/,
    undefined,
    "Create wizard's MCP servers step listing saved registrations (notion, linear, and filesystem) with Browse catalog and Review template actions.",
  ),
  name: "MCP Servers",
};
export const ProjectDetails = screen(
  "ready",
  review,
  /Save template/,
  undefined,
  "Review template step named web-tools with no host workspace, showing Save template and Save & launch actions.",
);
export const ProjectReview = screen(
  "ready",
  [...review, "Advanced"],
  /Advanced options/,
  undefined,
  "Review template step for web-tools with the Advanced sidebar open, showing save location, live environment file preview, and technical details.",
);
export const Finished = {
  ...screen(
    "ready",
    [...review, "Save template"],
    /Template saved/,
    undefined,
    "Finished panel after saving the web-tools template, showing the saved template summary, saved YAML disclosure, and Launch sandbox action.",
  ),
  name: "Template Saved",
};
export const Launched = {
  ...screen(
    "ready",
    [...review, "Save & launch"],
    /Sandbox launched/,
    undefined,
    "Launch screen after saving and launching the web-tools template, showing Sandbox launched, the CLI console, and View sandbox and Done actions.",
  ),
  name: "Sandbox Launched",
};
