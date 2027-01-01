import type { StorybookConfig } from "@storybook/react-vite";
import remarkGfm from "remark-gfm";

export default {
  framework: "@storybook/react-vite",
  stories: ["../src/**/*.mdx", "../src/**/*.stories.tsx"],
  addons: [
    {
      name: "@storybook/addon-docs",
      options: {
        mdxPluginOptions: { mdxCompileOptions: { remarkPlugins: [remarkGfm] } },
      },
    },
    "@storybook/addon-a11y",
    "@storybook/addon-vitest",
  ],
  storySorts: [
    {
      includeNames: true,
      order: [
        "Introduction",
        "Foundations",
        ["Docs", "Palette", "Design Tokens", "Typography", "Icons"],
        "Components",
        [
          "Docs",
          "Buttons",
          "Avatars",
          "Badges",
          "State Pills",
          "Sandbox Sunrise",
          "Status Strip",
          "Banners",
          "Notifications",
          "Progress",
          "Fields",
          "Locked Fields",
          "Field Feedback",
          "Validation States",
          "Open Select",
          "Empty Select",
          "Search",
          "Combobox",
          "Open Combobox",
          "No Suggestions",
          "Choice Cards",
          "Info Tip",
          "Page Heading",
          "Header Variants",
          "Detail Pane",
          "Launch Console",
          "Launch Phases",
          "Splash",
          "Transparent Splash",
        ],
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
  // TypeScript 7.0 lacks the compiler API used by Storybook's docgen server; reactDocgen: false also stops builder fallback since react-docgen is uninstalled.
  features: {
    sidebarOnboardingChecklist: false,
    menuOnboardingChecklist: false,
    docgenServer: false,
  },
  typescript: { reactDocgen: false },
  managerHead: '<link rel="icon" type="image/png" href="./logo.png" />',
} satisfies StorybookConfig;
