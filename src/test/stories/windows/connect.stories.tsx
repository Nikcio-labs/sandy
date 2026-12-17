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
  ["Open web"],
  /Open Terminal/,
  undefined,
  "Connect dialog for the running web sandbox in Terminal mode, showing the Open Terminal action and collapsible SSH connection details.",
);
export const Editor = {
  ...screen(
    "ready",
    ["Open web", "VS Code"],
    /Connect with VS Code/,
    undefined,
    "Connect dialog switched to VS Code, showing Remote SSH editor steps for the web.sbx host and SSH connection details.",
  ),
  name: "VS Code",
};
export const CompactEditor = {
  ...Editor,
  globals: compact,
  parameters: {
    docs: {
      description: {
        story:
          "Compact-window VS Code connect dialog for the running web sandbox, showing the editor steps and SSH connection details.",
      },
    },
  },
  name: "Compact VS Code",
};
export const Server = {
  ...screen(
    "ready",
    ["Open web", "OpenCode Desktop"],
    /web\.sbx/,
    undefined,
    "Connect dialog switched to OpenCode Desktop, showing SSH server setup steps for the web.sbx host.",
  ),
  name: "OpenCode Desktop",
};
