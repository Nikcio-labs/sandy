import type { StorybookConfig } from "@storybook/react-vite";

export default {
  framework: "@storybook/react-vite",
  stories: ["../src/**/*.stories.tsx"],
  features: { sidebarOnboardingChecklist: false },
  typescript: { reactDocgen: false },
} satisfies StorybookConfig;
