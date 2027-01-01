import type { Meta } from "@storybook/react-vite";
import App from "../../../App";

import { screen } from "../../../test/stories/screen";

const catalog = ["MCP servers"];

export default { title: "Windows/MCP servers/Custom server", component: App } satisfies Meta<
  typeof App
>;

const custom = [...catalog, "Custom server"];
export const WebServer = screen(
  "ready",
  custom,
  /Server URL/,
  undefined,
  "Custom server dialog in Web server mode, showing the name and Server URL fields.",
);
export const DockerPackage = screen(
  "ready",
  [...custom, { role: "radio", name: /Docker package/ }],
  /Package URL/,
  undefined,
  "Custom server dialog switched to Docker package mode, showing the package manifest URL field.",
);
export const LocalApp = screen(
  "ready",
  [
    ...custom,
    { role: "radio", name: /Local app/ },
    "Add variable",
    { scrollTo: "Variables (optional)" },
  ],
  /Add variable/,
  undefined,
  "Custom server dialog in Local app mode after adding a variable row, scrolled to the Variables section for environment values.",
);
export const InvalidServer = screen(
  "ready",
  [...custom, { fill: /^Name$/, value: "notion" }],
  /That name is already saved/,
  undefined,
  "A duplicate registration name is marked invalid before submission.",
);
export const RemoteAuthentication = screen(
  "ready",
  [...catalog, /^Linear/, { reveal: "Advanced" }, { scrollTo: "OAuth scopes" }],
  /Callback port/,
  undefined,
  "Linear server dialog with Advanced remote connection settings expanded, showing callback port, OAuth scopes, and custom header controls.",
);
export const RequestHeaders = screen(
  "ready",
  [
    ...catalog,
    /^Context7/,
    { reveal: "Advanced" },
    "Add header",
    { fill: /HTTP header name/, value: "Authorization" },
    { fill: /HTTP header value/, value: "Bearer example-key" },
    { scrollTo: "Add header" },
  ],
  /Existing secrets/,
  undefined,
  "Context7 server dialog with a custom Authorization header added in Advanced and the existing-secrets notice visible.",
);
export const LaunchSettings = screen(
  "ready",
  [...catalog, /^Playwright/, { reveal: "Advanced" }, { scrollTo: "Arguments (one per line)" }],
  /Add variable/,
  undefined,
  "Playwright server dialog with Advanced launch settings expanded, showing the program arguments field and the Variables section with Add variable.",
);
