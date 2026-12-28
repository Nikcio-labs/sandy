import type { Meta } from "@storybook/react-vite";
import App from "../../../App";
import { compact, screen } from "./screen";

export default {
  title: "Windows/Connect",
  component: App,
  parameters: {
    docs: {
      description: {
        component:
          "Connect dialog for opening a running sandbox in a native terminal or an editor over SSH.",
      },
    },
  },
} satisfies Meta<typeof App>;

export const Terminal = screen(
  "ready",
  ["Open options for web", "Terminal"],
  /Open Terminal/,
  undefined,
  "Connect dialog for the running web sandbox in Terminal mode, showing the Open Terminal action and collapsible SSH connection details.",
);
export const Editor = {
  ...screen(
    "ready",
    ["Open options for web"],
    /VS Code/,
    undefined,
    "Open options menu with the direct VS Code Remote SSH action.",
  ),
  name: "Open options",
};
export const CompactEditor = {
  ...Editor,
  globals: compact,
  parameters: {
    docs: {
      description: {
        story: "Compact-window open options for a running sandbox.",
      },
    },
  },
  name: "Compact open options",
};
export const Server = {
  ...screen(
    "ready",
    ["Open options for web", "OpenCode Desktop"],
    /web\.sbx/,
    undefined,
    "Connect dialog switched to OpenCode Desktop, showing SSH server setup steps for the web.sbx host.",
  ),
  name: "OpenCode Desktop",
};
