import type { Meta } from "@storybook/react-vite";
import App from "../../../App";
import { compact, screen } from "./screen";

export default {
  title: "Windows/Settings",
  component: App,
} satisfies Meta<typeof App>;

export const Settings = screen("ready", ["Settings"], /Check for updates/);
export const CompactSettings = { ...Settings, globals: compact, tags: ["compact"] };
export const Providers = {
  ...screen("ready", ["Settings", /Kit providers/], /Save providers/),
  name: "Kit Providers",
};
export const Secrets = screen("ready", ["Settings", /^Secrets/], /no stored secrets/);
export const AddSecret = {
  ...screen("ready", ["Settings", /^Secrets/, "Add secret"], /Scope/),
  name: "Add Secret",
};
export const CompactSecret = { ...AddSecret, globals: compact, tags: ["compact"] };
export const SandboxSettings = screen(
  "ready",
  ["Settings", /Sandbox settings/],
  /clipboard\.imagePaste/,
);
export const CompactSandboxSettings = { ...SandboxSettings, globals: compact, tags: ["compact"] };
export const Diagnostics = screen("ready", ["Settings", /Advanced/], /start_sandbox/);
