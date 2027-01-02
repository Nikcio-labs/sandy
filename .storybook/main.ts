import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type { StorybookConfig } from "@storybook/react-vite";
import remarkGfm from "remark-gfm";
import type { Plugin } from "vite-plus";
import { collectUsage } from "./usage.ts";

const USAGE_VIRTUAL_ID = "virtual:sandy-usage";
const USAGE_RESOLVED_ID = `\0${USAGE_VIRTUAL_ID}`;

function usagePlugin(rootDir: string): Plugin {
  const srcDir = resolve(rootDir, "src");
  const testDir = resolve(rootDir, "src", "test");
  return {
    name: "sandy-storybook-usage",
    resolveId(id) {
      if (id === USAGE_VIRTUAL_ID) return USAGE_RESOLVED_ID;
      return undefined;
    },
    load(id) {
      if (id !== USAGE_RESOLVED_ID) return undefined;
      return `export default ${JSON.stringify(collectUsage(rootDir))};`;
    },
    handleHotUpdate({ file, server }) {
      const normalized = resolve(file);
      if (!normalized.startsWith(srcDir) || normalized.startsWith(testDir)) return undefined;
      const mod = server.moduleGraph.getModuleById(USAGE_RESOLVED_ID);
      if (mod) {
        server.moduleGraph.invalidateModule(mod);
        return [mod];
      }
      return undefined;
    },
  };
}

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
          "Validation States",
          "Open Select",
          "Search",
          "Combobox",
          "Open Combobox",
          "Choice Cards",
          "Info Tip",
          "Page Heading",
          "Detail Pane",
          "Launch Console",
          "Splash",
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
  viteFinal(config) {
    const rootDir = fileURLToPath(new URL("..", import.meta.url));
    config.plugins = [...(config.plugins ?? []), usagePlugin(rootDir)];
    return config;
  },
} satisfies StorybookConfig;
