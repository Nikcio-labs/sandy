import type { Meta } from "@storybook/react-vite";
import App from "../../../App";
import { emptySecretsResponse } from "../../../test/fixtures";
import { fail, pending, screen } from "../../../test/stories/screen";

export default { title: "Windows/Settings/Credentials", component: App } satisfies Meta<typeof App>;

const secrets = ["Settings", /^Secrets/];
export const SavingSecret = screen(
  "ready",
  [
    ...secrets,
    "Add secret",
    { fill: /^Scope$/, value: "global" },
    { fill: /^Secret name$/, value: "github" },
    { fill: /^New value$/, value: "synthetic" },
    { dialogAction: "Add secret" },
  ],
  /Adding…/,
  pending("set_secret"),
  "Both dropdowns and the value are locked while the credential is being saved.",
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
export const SecretsFailed = screen(
  "ready",
  secrets,
  /Couldn’t read stored secrets/,
  fail("list_secrets", "Credential store unavailable."),
  "A failed read offers retry rather than an empty list.",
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
export const ScopeHint = screen(
  "ready",
  [...secrets, "Add secret", { fill: /^Scope$/, value: "next-project" }],
  /Type a sandbox name/,
  undefined,
  "An unmatched scope is allowed; the hint is disabled and the new sandbox name stays editable.",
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
