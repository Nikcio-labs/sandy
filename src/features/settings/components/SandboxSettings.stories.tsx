import type { Meta } from "@storybook/react-vite";
import App from "../../../App";

import { screen } from "../../../test/stories/screen";

export default { title: "Windows/Settings/Preferences", component: App } satisfies Meta<typeof App>;

const settings = ["Settings", /Sandbox settings/];
export const ManagedSetting = screen(
  "ready",
  [...settings, { fill: /Filter settings/, value: "ssh.autoCreate" }],
  /ssh.autoCreate/,
  undefined,
  "A setting unavailable to the CLI displays its error instead of assuming a false value.",
);
export const InvalidNumber = screen(
  "ready",
  [...settings, { fill: /daemon.log.maxBackups/, value: "4.5" }],
  /Enter a whole number/,
  undefined,
  "Fractional values are invalid for integer settings.",
);
export const InvalidJson = screen(
  "ready",
  [...settings, { fill: /kit.allowedSources/, value: "not-json" }],
  /^Apply$/,
  undefined,
  "A malformed JSON draft stays editable without changing the saved setting.",
);
