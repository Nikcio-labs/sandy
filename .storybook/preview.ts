import type { Preview } from "@storybook/react-vite";
import { STORY_FINISHED } from "storybook/internal/core-events";
import { addons } from "storybook/preview-api";
import { windows } from "./viewports";
import "../src/styles/index.css";

function viewport(name: string, { width, height }: { width: number; height: number }) {
  return { name, styles: { width: `${width}px`, height: `${height}px` } };
}

// Visual review needs the final play result, not the initial React paint.
addons.getChannel().on(STORY_FINISHED, ({ status }: { status: string }) => {
  document.documentElement.dataset.storyResult = status;
});

export default {
  parameters: {
    throwPlayFunctionExceptions: true,
    layout: "fullscreen",
    viewport: {
      options: {
        desktop: viewport("Main window", windows.desktop),
        compact: viewport("Compact window", windows.compact),
        setup: viewport("Setup window", windows.setup),
        splash: viewport("Splash window", windows.splash),
      },
    },
    options: { storySort: { order: ["Foundations", "Components", "Windows"] } },
  },
} satisfies Preview;
