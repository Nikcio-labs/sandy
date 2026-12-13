import type { StorybookConfig } from "@storybook/react-vite";

export default {
  framework: "@storybook/react-vite",
  stories: ["../src/**/*.stories.tsx"],
  storySorts: [
    {
      order: [
        "Foundations",
        "Components",
        "Windows",
        ["Setup", "Dashboard", "Create", "Connect", "Templates", "Settings", "Updates"],
      ],
    },
  ],
  core: { disableTelemetry: true },
  // TypeScript 7.0 lacks the compiler API used by Storybook's docgen server;
  // reactDocgen: false also stops builder fallback since react-docgen is uninstalled.
  features: { sidebarOnboardingChecklist: false, docgenServer: false },
  typescript: { reactDocgen: false },
} satisfies StorybookConfig;
