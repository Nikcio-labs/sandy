import type { Meta } from "@storybook/react-vite";
import App from "../../../App";
import { fail, pending, screen } from "../../../test/stories/screen";

import { create } from "./CreatePage.story-helpers";

export default { title: "Windows/Create/Discovery states", component: App } satisfies Meta<
  typeof App
>;

export const NoProviders = screen(
  "ready",
  create,
  /No providers are set up yet/,
  (mock) => {
    mock.handle("get_providers", () => []);
  },
  "With no discovery sources, the wizard points to Settings and blocks Next.",
);
export const NeedsTrust = screen(
  "ready",
  create,
  /Trust provider/,
  (mock) => {
    mock.handle("trusted_sources", () => []);
  },
  "An enabled repository can be discovered before the user grants launch trust.",
);
export const Discovering = screen(
  "ready",
  [...create, "Next"],
  /Loading kits/,
  pending("discover_kits"),
  "Provider controls are locked during discovery.",
);
export const DiscoveryFailed = screen(
  "ready",
  [...create, "Next"],
  /Retry discovery/,
  fail("discover_kits", "Provider unavailable."),
  "A discovery failure preserves provider choices and offers Retry discovery.",
);
export const NoAgentsMatch = screen(
  "ready",
  [...create, "Next", { fill: /Search agents and workloads/, value: "unlisted" }],
  /No matching agents/,
  undefined,
  "Clearing a failed search restores the agent grid.",
);
