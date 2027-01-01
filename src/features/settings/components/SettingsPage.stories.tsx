import type { Meta } from "@storybook/react-vite";
import App from "../../../App";
import { setupCompleteResponse } from "../../../test/fixtures";
import { fail, screen } from "../../../test/stories/screen";

export default {
  title: "Windows/Settings",
  tags: ["autodocs"],
  component: App,
  parameters: {
    docs: {
      description: {
        component: "Settings home with kit providers, secrets, sandbox settings and diagnostics.",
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
export const SetupCheckFailed = screen(
  "ready",
  ["Settings"],
  /We couldn’t check your setup/,
  fail("check_setup", "Setup unavailable."),
  "A failed setup check does not block the rest of Settings.",
);
export const PartialSetup = screen(
  "ready",
  ["Settings"],
  /Some setup checks are temporarily unavailable/,
  (mock) => {
    mock.handle("check_setup", () => ({
      ...setupCompleteResponse,
      signed_in: null,
      issues: ["Authentication check timed out."],
    }));
  },
  "An unknown sign-in result offers another check rather than a sign-out verdict.",
);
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
export const SandboxSettings = screen(
  "ready",
  ["Settings", /Sandbox settings/],
  /clipboard\.imagePaste/,
  undefined,
  "Sandbox settings pane listing CLI-reported preferences such as clipboard.imagePaste, with immediate switches, Apply and Reset controls, and search.",
);
export const Secrets = screen(
  "ready",
  ["Settings", /^Secrets/],
  /mcp:verify-7cedf256:header-context7_api_key:endpoint/,
  undefined,
  "Secrets pane showing the stored global MCP gateway credential with its masked preview, Set value, and Remove actions.",
);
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
export const Diagnostics = screen(
  "ready",
  ["Settings", /Advanced/],
  /start_sandbox/,
  undefined,
  "Advanced diagnostics pane showing the newest-first log entries including start_sandbox, with filters, expandable details, and copy, open-folder, and clear actions.",
);
