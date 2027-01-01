import type { Meta } from "@storybook/react-vite";
import App from "../../../App";
import { compact, fail, pending, screen } from "./screen";

const resetMethod = () => {
  localStorage.removeItem("sandy.openMethod");
};

export default {
  title: "Windows/Connect",
  tags: ["autodocs"],
  beforeEach: resetMethod,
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
  ["Open web"],
  /Opened a terminal for web\./,
  undefined,
  "Terminal is the default method and launches directly from the row's Open action.",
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

export const VSCode = {
  ...screen(
    "ready",
    ["Open options for web", "VS Code"],
    /Requested VS Code for web/,
    undefined,
    "VS Code launches directly and becomes the selected inspector method.",
  ),
  name: "VS Code",
};
export const LoadingConnection = screen(
  "ready",
  ["Open options for web", "OpenCode Desktop"],
  /Reading connection information/,
  pending("connection_info"),
  "OpenCode Desktop shows a loading message while reading SSH configuration.",
);
export const ConnectionFailed = screen(
  "ready",
  ["Open options for web", "OpenCode Desktop"],
  /SSH configuration unavailable/,
  fail("connection_info", "SSH configuration unavailable"),
  "The fallback web.sbx host remains visible after a failed connection lookup.",
);
export const TerminalFailed = screen(
  "ready",
  ["Open web"],
  /Terminal unavailable/,
  fail("open_terminal", "Terminal unavailable"),
  "A failed terminal launch leaves the dashboard usable.",
);
