import type { Action } from "../../../test/stories/screen";

export const create = ["Create sandbox"];
export const mixins: Action[] = [
  ...create,
  "Next",
  { role: "radio", name: /^shell\b/ },
  "Choose tools",
  { role: "checkbox", name: /^Node\.js \/ PNPM/ },
];
export const mcp: Action[] = [...mixins, "Choose MCP servers"];
export const review: Action[] = [...mcp, "Review template", { project: "web-tools" }];
