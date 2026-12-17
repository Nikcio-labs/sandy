import type { Meta } from "@storybook/react-vite";
import App from "../../../App";
import { emptySecretsResponse } from "../../fixtures";
import { compact, screen } from "./screen";

export default {
  title: "Windows/Settings",
  component: App,
} satisfies Meta<typeof App>;

export const Settings = screen("ready", ["Settings"], /Check for updates/);
export const CompactSettings = { ...Settings, globals: compact };
export const Providers = {
  ...screen("ready", ["Settings", /Kit providers/], /Save providers/),
  name: "Kit Providers",
};
export const Secrets = screen(
  "ready",
  ["Settings", /^Secrets/],
  /mcp:verify-7cedf256:header-context7_api_key:endpoint/,
);
export const EmptySecrets = {
  ...screen("ready", ["Settings", /^Secrets/], /The CLI reported no stored secrets/, (mock) => {
    mock.handle("list_secrets", () => structuredClone(emptySecretsResponse));
  }),
  name: "Empty Secrets",
};
export const AddSecret = {
  ...screen("ready", ["Settings", /^Secrets/, "Add secret"], /Scope/),
  name: "Add Secret",
};
export const CompactSecret = { ...AddSecret, globals: compact };
export const SandboxSettings = screen(
  "ready",
  ["Settings", /Sandbox settings/],
  /clipboard\.imagePaste/,
);
export const CompactSandboxSettings = { ...SandboxSettings, globals: compact };
export const Diagnostics = screen("ready", ["Settings", /Advanced/], /start_sandbox/);
