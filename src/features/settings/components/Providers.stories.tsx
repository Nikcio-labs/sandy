import type { Meta } from "@storybook/react-vite";
import App from "../../../App";

import { pending, screen } from "../../../test/stories/screen";

export default { title: "Windows/Settings/Kit sources", component: App } satisfies Meta<typeof App>;

const providers = ["Settings", /Kit providers/];
export const KitProviders = screen(
  "ready",
  providers,
  /Save providers/,
  undefined,
  "Saved kit providers with editable repository, version selector, and save bar.",
);
export const LoadingProviders = screen(
  "ready",
  providers,
  /Loading saved providers/,
  pending("get_providers"),
  "Provider configuration is pending and cannot be overwritten.",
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
