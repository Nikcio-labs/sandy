import type { StorybookConfig } from "@storybook/react-vite";

export default {
  framework: "@storybook/react-vite",
  stories: ["../src/**/*.mdx", "../src/**/*.stories.tsx"],
  addons: [
    "@storybook/addon-docs",
    "@storybook/addon-a11y",
    "@storybook/addon-vitest",
  ],
  storySorts: [
    {
      order: [
        "Introduction",
        "Foundations",
        "Components",
        "Windows",
        [
          "Setup",
          "Dashboard",
          "Create",
          "Connect",
          "Templates",
          "MCP servers",
          "Settings",
          "Updates",
        ],
      ],
    },
  ],
  core: { disableTelemetry: true, disableWhatsNewNotifications: true },
  // TypeScript 7.0 lacks the compiler API used by Storybook's docgen server;
  // reactDocgen: false also stops builder fallback since react-docgen is uninstalled.
  features: {
    sidebarOnboardingChecklist: false,
    menuOnboardingChecklist: false,
    docgenServer: false,
  },
  typescript: { reactDocgen: false },
  managerHead: '<link rel="icon" type="image/png" href="./logo.png" />',
} satisfies StorybookConfig;
