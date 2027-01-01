import { fileURLToPath } from "node:url";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "vite-plus";
import { playwright } from "vite-plus/test/browser-playwright";

const host = process.env.TAURI_DEV_HOST;

// Vitest mutates each browser instance to add its project-qualified name, so every project needs its own instance objects.
function browserConfig() {
  return {
    enabled: true,
    provider: playwright(),
    instances: [{ browser: "chromium" as const }],
    headless: true,
    screenshotFailures: false,
  };
}

export default defineConfig(async () => {
  // Loading the Storybook Vitest plugin pulls in Storybook's Node graph, so only resolve it when Vitest is actually loading this config.
  const storybookPlugins = process.env.VITEST
    ? await (await import("@storybook/addon-vitest/vitest-plugin")).storybookTest({
        configDir: ".storybook",
        storybookScript: "pnpm storybook",
      })
    : [];

  return {
    plugins: [
      tailwindcss(),
      {
        name: "sandy-browser-testing",
        apply: "serve",
        transformIndexHtml: {
          order: "pre",
          handler(html, { originalUrl }) {
            // Keep the mock bridge out of the production module graph entirely.
            if (new URL(originalUrl ?? "/", "http://localhost").searchParams.has("testing")) {
              return html.replace("/src/main.tsx", "/src/test/mode/start.tsx");
            }
          },
        },
      },
    ],
    fmt: {},
    lint: {
      plugins: ["typescript", "unicorn", "oxc", "react", "import"],
      jsPlugins: [
        { name: "vite-plus", specifier: "vite-plus/oxlint-plugin" },
        { name: "sandy", specifier: "./scripts/boundaries.mjs" },
      ],
      categories: { correctness: "error" },
      rules: {
        "vite-plus/prefer-vite-plus-imports": "error",
        "sandy/boundaries": "error",
        "import/no-cycle": "error",
        "react/rules-of-hooks": "error",
        "react/exhaustive-deps": "error",
        // The compiler rule also flags state updates after an awaited IPC call.
        "react/set-state-in-effect": "off",
        "typescript/no-explicit-any": "error",
        "typescript/no-floating-promises": "error",
        "typescript/no-misused-promises": "error",
        "typescript/no-require-imports": "error",
        "typescript/no-unsafe-assignment": "error",
        "typescript/no-unsafe-member-access": "error",
        "typescript/no-unsafe-call": "error",
        "typescript/no-unsafe-return": "error",
        "typescript/no-unsafe-argument": "error",
        "typescript/switch-exhaustiveness-check": "error",
      },
      overrides: [
        {
          files: ["src/**/*.{ts,tsx}"],
          rules: {
            "no-restricted-globals": ["error", "fetch", "XMLHttpRequest", "WebSocket"],
          },
        },
      ],
      options: { typeAware: true, typeCheck: true },
    },
    optimizeDeps: {
      // Pre-bundle react-dom and UI primitives up front so Vitest browser tests never trigger a mid-run re-optimization reload.
      include: [
        "react-dom",
        "@ui-sdk/react/button",
        "@ui-sdk/react/switch",
        "class-variance-authority",
        "clsx",
        "tailwind-merge",
      ],
    },
    test: {
      projects: [
        {
          extends: true,
          test: {
            name: "app",
            include: ["src/**/*.test.{ts,tsx}"],
            // Accessibility checks need real layout and computed styles: axe runs in an actual Chromium page (via the bundled Playwright provider) rather than a DOM stub.
            browser: browserConfig(),
            testTimeout: 60_000,
          },
        },
        {
          extends: true,
          plugins: storybookPlugins,
          test: {
            name: "storybook",
            browser: browserConfig(),
            testTimeout: 60_000,
          },
        },
      ],
    },
    clearScreen: false,
    server: {
      port: 1420,
      strictPort: true,
      host: host || false,
      hmr: host
        ? {
            protocol: "ws",
            host,
            port: 1421,
          }
        : undefined,
      watch: {
        ignored: ["**/src-tauri/**"],
      },
    },
    envPrefix: ["VITE_", "TAURI_ENV_*"],
    build: {
      target: "es2021",
      minify: !process.env.TAURI_ENV_DEBUG ? "oxc" : false,
      sourcemap: !!process.env.TAURI_ENV_DEBUG,
      rollupOptions: {
        input: {
          main: fileURLToPath(new URL("./index.html", import.meta.url)),
          splash: fileURLToPath(new URL("./splash.html", import.meta.url)),
        },
      },
    },
  };
});
