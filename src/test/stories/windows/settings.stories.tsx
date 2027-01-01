import type { Meta } from "@storybook/react-vite";
import App from "../../../App";
import { emptySecretsResponse, setupCompleteResponse } from "../../fixtures";
import { compact, fail, pending, screen } from "./screen";

export default {
  title: "Windows/Settings",
  tags: ["autodocs"],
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

const providers = ["Settings", /Kit providers/];
const secrets = ["Settings", /^Secrets/];
const settings = ["Settings", /Sandbox settings/];
const advanced = ["Settings", /Advanced/];

export const LocalProvider = screen(
  "ready",
  [...providers, "Add local folder"],
  /Kit folder/,
  undefined,
  "Local kit discovery uses a folder instead of a repository and release picker.",
);
export const GitHubProvider = screen(
  "ready",
  [...providers, "Add GitHub repo"],
  /Repository/,
  undefined,
  "A new GitHub provider has an editable repository and optional version.",
);
export const ProviderTrust = screen(
  "ready",
  providers,
  /Not trusted yet/,
  (mock) => {
    mock.handle("trusted_sources", () => []);
  },
  "Enabling discovery does not grant permission to launch untrusted kits.",
);
export const EmptyProviders = screen(
  "ready",
  providers,
  /No providers configured/,
  (mock) => {
    mock.handle("get_providers", () => []);
  },
  "Both provider types can be added to an empty configuration.",
);
export const LoadingProviders = screen(
  "ready",
  providers,
  /Loading saved providers/,
  pending("get_providers"),
  "Provider configuration is pending and cannot be overwritten.",
);
export const SetSecret = screen(
  "ready",
  [...secrets, "Set value"],
  /New value/,
  undefined,
  "Replacing a stored secret starts with an empty write-only value.",
);
export const RemoveSecret = screen(
  "ready",
  [...secrets, "Remove"],
  /Remove secret/,
  undefined,
  "Removing a credential requires confirmation naming the secret.",
);
export const RegistrySecret = screen(
  "ready",
  secrets,
  /ghcr.io/,
  (mock) => {
    mock.handle("list_secrets", () => ({
      ...emptySecretsResponse,
      secrets: [
        {
          scope: "host-only",
          scopeKind: "hostOnly",
          type: "registry",
          name: "ghcr.io",
          secret: "(stored)",
        },
      ],
    }));
  },
  "A host-only registry credential has no service-secret actions.",
);
export const SecretsFailed = screen(
  "ready",
  secrets,
  /Couldn’t read stored secrets/,
  fail("list_secrets", "Credential store unavailable."),
  "A failed read offers retry rather than an empty list.",
);
export const ManagedSetting = screen(
  "ready",
  [...settings, { fill: /Filter settings/, value: "ssh.autoCreate" }],
  /ssh.autoCreate/,
  undefined,
  "A setting unavailable to the CLI displays its error instead of assuming a false value.",
);
export const InvalidNumber = screen(
  "ready",
  [...settings, { fill: /daemon.log.maxBackups/, value: "4.5" }],
  /Enter a whole number/,
  undefined,
  "Fractional values are invalid for integer settings.",
);
export const InvalidJson = screen(
  "ready",
  [...settings, { fill: /kit.allowedSources/, value: "not-json" }],
  /^Apply$/,
  undefined,
  "A malformed JSON draft stays editable without changing the saved setting.",
);
export const ErrorsOnly = screen(
  "ready",
  [...advanced, { select: { name: /Show/, value: "Errors only" } }],
  /start_sandbox/,
  undefined,
  "The diagnostic filter keeps the failed command and hides successful entries.",
);
export const DiagnosticsFailed = screen(
  "ready",
  advanced,
  /The diagnostic log could not be read/,
  fail("read_debug_log", "Log unavailable."),
  "An unreadable log offers retry without exposing stale content.",
);
export const ScopeHint = screen(
  "ready",
  [...secrets, "Add secret", { fill: /^Scope$/, value: "next-project" }],
  /Type a sandbox name/,
  undefined,
  "An unmatched scope is allowed; the hint is disabled and the new sandbox name stays editable.",
);
export const SecretSources = screen(
  "ready",
  secrets,
  /Custom secrets/,
  (mock) => {
    mock.handle("list_secrets", () => ({
      secrets: [
        {
          scope: "global",
          scopeKind: "global",
          type: "service",
          name: "github",
          secret: "(stored)",
        },
        {
          scope: "web",
          scopeKind: "sandbox",
          type: "service",
          name: "example/service",
          secret: "(stored)",
        },
      ],
      shadowedServices: ["github"],
      envOnlyCount: 2,
      customSecrets: [
        {
          scope: "web",
          environmentVariable: "EXAMPLE_TOKEN",
          placeholder: null,
          targets: ["example.test"],
        },
      ],
    }));
  },
  "Shadowed, custom and environment-only credentials are distinguished from editable service secrets.",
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
