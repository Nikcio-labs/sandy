import type { Meta } from "@storybook/react-vite";
import App from "../../../App";
import { compact, screen } from "./screen";

export default {
  title: "Windows/Connect",
  component: App,
} satisfies Meta<typeof App>;

export const Terminal = screen("ready", ["Open web"], /Open Terminal/);
export const Editor = {
  ...screen("ready", ["Open web", "VS Code"], /Connect with VS Code/),
  name: "VS Code",
};
export const CompactEditor = { ...Editor, globals: compact, tags: ["compact"] };
export const Server = {
  ...screen("ready", ["Open web", "OpenCode Desktop"], /web\.sbx/),
  name: "OpenCode Desktop",
};
