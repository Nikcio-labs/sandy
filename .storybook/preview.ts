import type { Preview } from "@storybook/react-vite";
import { STORY_FINISHED } from "storybook/internal/core-events";
import { addons } from "storybook/preview-api";
import DocsPage from "./DocsPage";
import { sandyPalette, sandyTheme } from "./theme";
import { windows } from "./viewports";
import { invariants } from "../src/test/properties/invariants";
import "../src/styles/index.css";
// OptionCard's tool variant is styled by the catalog, which isolated component stories don't mount.
import "../src/features/create/components/MixinStep.css";
import "./preview.css";

function viewport(name: string, { width, height }: { width: number; height: number }) {
  return {
    name,
    type: "desktop" as const,
    styles: { width: `${width}px`, height: `${height}px` },
  };
}

// Visual review needs the final play result, not the initial React paint.
addons.getChannel().on(STORY_FINISHED, ({ status }: { status: string }) => {
  document.documentElement.dataset.storyResult = status;
});

export default {
  async afterEach({ viewMode, title }) {
    if (viewMode !== "story" || title === "Foundations") return;
    await new Promise(requestAnimationFrame);
    for (const { rule, check } of invariants) {
      try {
        check();
      } catch (error) {
        throw new Error(`${rule}\n${String(error)}`);
      }
    }
  },
  // Responsive stays the default so app windows fill the preview iframe; stories opt into compact/setup/splash through globals.viewport.value.
  initialGlobals: {
    backgrounds: { value: "paper" },
  },
  parameters: {
    throwPlayFunctionExceptions: true,
    layout: "fullscreen",
    backgrounds: {
      options: {
        paper: { name: "Paper", value: sandyPalette.paper },
        surface: { name: "Surface", value: sandyPalette.surface },
        "surface-soft": { name: "Surface soft", value: sandyPalette.surfaceSoft },
        "surface-sunken": { name: "Surface sunken", value: sandyPalette.surfaceSunken },
        rail: { name: "Rail", value: sandyPalette.rail },
        sun: { name: "Sun", value: sandyPalette.sun },
      },
      grid: { cellSize: 8, cellAmount: 5, opacity: 0.35 },
    },
    viewport: {
      options: {
        desktop: viewport("Main window", windows.desktop),
        compact: viewport("Compact window", windows.compact),
        setup: viewport("Setup window", windows.setup),
        splash: viewport("Splash window", windows.splash),
      },
    },
    // Match src/test/axe.ts: scan the WCAG 2.1 AA rule set and skip checks that make no sense inside a Chromium desktop webview.
    a11y: {
      test: "error",
      context: "body",
      options: {
        runOnly: {
          type: "tag" as const,
          values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"],
        },
      },
      config: {
        rules: [
          { id: "region", enabled: false },
          { id: "frame-title", enabled: false },
          { id: "frame-tested", enabled: false },
          { id: "unique-frames", enabled: false },
        ],
      },
    },
    controls: {
      matchers: { color: /(background|color)$/i },
      presetColors: [
        { color: sandyPalette.brand, title: "Brand" },
        { color: sandyPalette.brandDark, title: "Brand dark" },
        { color: sandyPalette.brandSoft, title: "Brand soft" },
        { color: sandyPalette.brandFaint, title: "Brand faint" },
        { color: sandyPalette.paper, title: "Paper" },
        { color: sandyPalette.surface, title: "Surface" },
        { color: sandyPalette.surfaceSoft, title: "Surface soft" },
        { color: sandyPalette.surfaceSunken, title: "Surface sunken" },
        { color: sandyPalette.rail, title: "Rail" },
        { color: sandyPalette.line, title: "Line" },
        { color: sandyPalette.ink, title: "Ink" },
        { color: sandyPalette.muted, title: "Muted" },
        { color: sandyPalette.sun, title: "Sun" },
      ],
    },
    docs: {
      theme: sandyTheme,
      page: DocsPage,
    },
  },
} satisfies Preview;
