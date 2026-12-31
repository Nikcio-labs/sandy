import type { Meta } from "@storybook/react-vite";
import App from "../../../App";
import { compact, screen } from "./screen";

const resetMethod = () => {
  localStorage.removeItem("sandy.openMethod");
};

export default {
  title: "Windows/Connect",
  component: App,
  parameters: {
    docs: {
      description: {
        component:
          "Open a running sandbox with the remembered method or view OpenCode Desktop SSH instructions.",
      },
    },
  },
} satisfies Meta<typeof App>;

export const Terminal = screen(
  "ready",
  ["Open options for web", "Terminal"],
  /Opened a terminal for web\./,
  resetMethod,
  "Terminal launches directly from the menu and becomes the primary action.",
);
export const Editor = {
  ...screen(
    "ready",
    ["Open options for web"],
    /VS Code/,
    resetMethod,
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
    resetMethod,
    "Connect dialog switched to OpenCode Desktop, showing SSH server setup steps for the web.sbx host.",
  ),
  name: "OpenCode Desktop",
};
