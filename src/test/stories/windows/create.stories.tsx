import type { Meta } from "@storybook/react-vite";
import App from "../../../App";
import { compact, screen, type Action } from "./screen";

export default {
  title: "Windows/Create",
  component: App,
} satisfies Meta<typeof App>;

const create = ["Create sandbox"];
export const Discovery = screen("ready", create, /nikcio\/docker-sandboxing/);
export const Agents = screen("ready", [...create, "Next"], /Recommended/);
const mixins: Action[] = [
  ...create,
  "Next",
  { role: "radio", name: /^shell\b/ },
  "Choose tools",
  { role: "checkbox", name: /^node\b/ },
];
const review: Action[] = [...mixins, "Review template", { project: "web-tools" }];
export const Mixins = screen(
  "ready",
  [...mixins, { role: "checkbox", name: /^rust\b/ }, { role: "checkbox", name: /^github-cli\b/ }],
  /nodeVersion: lts/,
);
export const CompactMixins = { ...Mixins, globals: compact, tags: ["compact"] };
export const MixinVersion = screen(
  "ready",
  [...mixins, { select: { name: /node version/i, value: "v3.1.3" } }],
  /Update to v4\.0\.0/,
);
export const ToolSettings = screen(
  "ready",
  [...mixins, { role: "checkbox", name: /^rust\b/ }, /^rust$/],
  /rustVersion/,
);
export const ProjectDetails = screen("ready", review, /Save template/);
export const ProjectReview = screen("ready", [...review, "Advanced"], /Advanced options/);
export const CompactAgents = { ...Agents, globals: compact, tags: ["compact"] };
export const CompactReview = { ...ProjectDetails, globals: compact, tags: ["compact"] };
export const Finished = {
  ...screen("ready", [...review, "Save template"], /Template saved/),
  name: "Template Saved",
};
export const Launched = {
  ...screen("ready", [...review, "Save & launch"], /Sandbox launched/),
  name: "Sandbox Launched",
};
export const CompactLaunched = { ...Launched, globals: compact, tags: ["compact"] };
