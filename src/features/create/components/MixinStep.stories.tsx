import type { Meta } from "@storybook/react-vite";
import App from "../../../App";
import { screen } from "../../../test/stories/screen";
import { mixins } from "./CreatePage.story-helpers";

export default { title: "Windows/Create/Tool options", component: App } satisfies Meta<typeof App>;

export const MixinVersion = screen(
  "ready",
  [...mixins, { select: { name: /Node\.js \/ PNPM version/i, value: "v3.1.3" } }],
  /Update to v4\.0\.0/,
  undefined,
  "Tools step with Node.js / PNPM switched to release v3.1.3, revealing the Update to v4.0.0 action in its version picker.",
);
export const ToolSettings = screen(
  "ready",
  [...mixins, { role: "checkbox", name: /^Rust \/ cargo/ }, /^Rust \/ cargo$/],
  /rustVersion/,
  undefined,
  "Tools step with the Rust / cargo settings expanded, showing its rustVersion input alongside the selected Node.js / PNPM tool.",
);
