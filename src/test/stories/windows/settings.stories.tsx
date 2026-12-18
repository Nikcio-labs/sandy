import type { Meta } from "@storybook/react-vite";
import App from "../../../App";
import { emptySecretsResponse } from "../../fixtures";
import { compact, screen } from "./screen";

export default {
  title: "Windows/Settings",
  component: App,
  parameters: {
    docs: {
      description: {
        component:
          "Settings home with kit providers, secrets, sandbox settings, diagnostics, and compact-window layouts.",
      },
    },
  },
} satisfies Meta<typeof App>;

export const Settings = screen(
  "ready",
  ["Settings"],
  /Check for updates/,
  undefined,
  "Settings home showing the Updates card in its idle state and links to Kit providers, Secrets, Sandbox settings, and Advanced.",
);
export const CompactSettings = {
  ...Settings,
  globals: compact,
  parameters: {
    docs: {
      description: {
        story:
          "Compact-window Settings home showing the Updates card and links to Kit providers, Secrets, Sandbox settings, and Advanced.",
      },
    },
  },
};
export const Providers = {
  ...screen(
    "ready",
    ["Settings", /Kit providers/],
    /Save providers/,
    undefined,
    "Kit providers pane showing the saved GitHub provider configuration and Add GitHub repo, Add local folder, and Save providers actions.",
  ),
  name: "Kit Providers",
};
export const Secrets = screen(
  "ready",
  ["Settings", /^Secrets/],
  /mcp:verify-7cedf256:header-context7_api_key:endpoint/,
  undefined,
  "Secrets pane showing the stored global MCP gateway credential with its masked preview, Set value, and Remove actions.",
);
export const EmptySecrets = {
  ...screen(
    "ready",
    ["Settings", /^Secrets/],
    /The CLI reported no stored secrets/,
    (mock) => {
      mock.handle("list_secrets", () => structuredClone(emptySecretsResponse));
    },
    "Secrets pane when the CLI reports no stored secrets, showing the empty-state note and Add secret action.",
  ),
  name: "Empty Secrets",
};
export const AddSecret = {
  ...screen(
    "ready",
    ["Settings", /^Secrets/, "Add secret"],
    /Scope/,
    undefined,
    "Add secret dialog over the Secrets pane with scope, secret name, and new value fields.",
  ),
  name: "Add Secret",
};
export const CompactSecret = {
  ...AddSecret,
  globals: compact,
  parameters: {
    docs: {
      description: {
        story:
          "Compact-window Add secret dialog over the Secrets pane with scope, secret name, and new value fields.",
      },
    },
  },
  name: "Compact Add Secret",
};
export const SandboxSettings = screen(
  "ready",
  ["Settings", /Sandbox settings/],
  /clipboard\.imagePaste/,
  undefined,
  "Sandbox settings pane listing CLI-reported preferences such as clipboard.imagePaste, with immediate switches, Apply and Reset controls, and search.",
);
export const CompactSandboxSettings = {
  ...SandboxSettings,
  globals: compact,
  parameters: {
    docs: {
      description: {
        story:
          "Compact-window Sandbox settings pane showing searchable CLI preferences with immediate switches and Apply controls.",
      },
    },
  },
};
export const Diagnostics = screen(
  "ready",
  ["Settings", /Advanced/],
  /start_sandbox/,
  undefined,
  "Advanced diagnostics pane showing the newest-first log entries including start_sandbox, with filters, expandable details, and copy, open-folder, and clear actions.",
);
