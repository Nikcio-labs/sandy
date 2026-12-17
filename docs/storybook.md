# Storybook

Sandy's Storybook is a local, browser-only catalogue of the visual language, shared controls, and complete desktop flows. It runs without the Tauri shell, `sbx`, Docker Sandboxes, GitHub, or an update server. Use Node 26, install dependencies with `pnpm install --frozen-lockfile`, and run `pnpm storybook`; open `http://localhost:6006`. Stories and app source hot-reload. Changes under `.storybook/` require restarting the command. If port 6006 is busy, stop the other Storybook process or pass a different port to the CLI.

The browser tests (`pnpm test:storybook` and `pnpm test`) use Playwright's Chromium binary, which is installed separately from the npm packages. Install it once on each machine, and again after upgrading Playwright:

```sh
pnpm exec playwright install chromium
```

On Linux, add `--with-deps` if the browser's system libraries are missing (`pnpm exec playwright install --with-deps chromium`), as CI does.

## What the sidebar contains

- **Introduction** is the standalone MDX overview page. It links to representative stories and summarises the catalogue.
- **Foundations** documents the visual system: **Palette** and **Design Tokens** read property names from `src/styles/theme.css` and show their resolved values, so new tokens appear automatically; **Typography** shows the display, heading, body, help, and monospace styles in context; **Icons** renders every icon in the shared registry.
- **Components** shows shared controls in isolation: buttons, avatars, badges, state pills, fields and validation states (text, textarea, select, path, secret, search, combobox, checkbox, radio, switch, option cards), banners, status strips, information tips, notifications, progress, page headings, panes, the launch console, SandboxSunrise, and the splash screen. Components and Foundations carry the `autodocs` tag, so each opens with a Docs tab and section description. Stories that define `args` expose them in Controls; stateful input samples keep their state in the canvas, so type, open, select, dismiss, or toggle them there. Fields validate as you type: invalid values show a red border and inline explanation, valid values show a green border, empty optional fields stay neutral, and prefilled forms stay quiet until edited, blurred, or submitted. The textarea samples include a monospaced editor that grows with its content.
- **Windows** mounts real Sandy feature UI against the in-memory [testing mode](testing-mode.md) bridge. Stories are grouped and sorted as **Setup**, **Dashboard**, **Create**, **Connect**, **Templates**, **MCP servers**, **Settings**, and **Updates**. They exercise feature components together, including dialogs and nested panes. All names, paths, responses, and credentials are synthetic. The fixture-backed state can change while a story is open, so actions, sign-in, template editing, and updates behave like the app. Fixtures and mocked handlers reset for each story, so a story starts fresh when you switch stories or remount, but module-level session state such as the once-per-session update auto-check can persist across switches; the Updates stories handle either cold or warm start to reach the view they document. **Windows → Dashboard** includes an **Add Server** picker story (`windows-dashboard--add-server`), **Windows → Settings** includes an **Empty Secrets** story (`windows-settings--empty-secrets`) for the confirmed empty list, **Windows → Updates** includes **Download Progress** (`windows-updates--download-progress`), and **Windows → MCP servers** covers the catalog at both window sizes, provider settings, custom setup, sign-in, saved registrations, and the shared **Sandbox Picker** and **Template Selection** views.

The desktop shell uses warm off-white surfaces, dark ink, and a clay accent for the main action. Status always has a text label. Prefer the shared button, panel, field, and type styles. Motion should explain a transition or confirm an action; verify interactions with reduced motion enabled so no information depends on movement.

## Storybook UI

- **Docs / autodocs** tabs show the Introduction MDX page, auto-generated documentation for tagged sections, and manual story descriptions. Stories without the `autodocs` tag (the Windows flows) have no generated docs entry.
- **Controls** edits story arguments live for stories that define args, such as avatar names, status copy, and headings. The preview configures color controls for arguments ending in `background` or `color` with preset swatches from the Sandy palette. Changes are per-story and can be reset from the panel.
- **Actions** logs callbacks passed as story args wrapped with `fn()`. The **StatusStrip** story wires its **Try again** action this way, so clicking it records the call and its arguments in the panel.
- **Interactions** shows the steps and timing of a story's `play` function, with stepping and replay controls.
- **Accessibility** runs axe in the preview for WCAG 2.1 AA using the same rule set and Chromium exclusions as `src/test/axe.ts`. `parameters.a11y.test` is `"error"`, so violations fail the story tests as well as appearing in the panel.
- **Viewport** offers Sandy's real window sizes from `src-tauri/tauri.conf.json`: **Main window** (1280 × 820), **Compact window** (600 × 480 minimum main window), **Setup window** (720 × 640), and **Splash window** (300 × 300). Responsive is the default so app windows fill the preview; Setup stories select the setup viewport automatically, compact variants explicitly set `compact`, and the splash story sets `splash` through `globals.viewport.value`.
- **Backgrounds** switches the canvas among the Sandy palette surfaces; **Paper** is the default and an 8px grid overlay is available for alignment checks.
- **Theme** applies the Sandy palette to the Storybook manager and docs pages; Sandy typography loads in the preview and docs where the app styles are imported, while the manager uses the system fallback font. Story order is fixed as Introduction, Foundations, Components, then Windows in flow order.

## Local checks

```sh
pnpm storybook
pnpm test:storybook
pnpm build-storybook
```

- `pnpm test:storybook` runs every story as Vitest browser tests in Chromium: a smoke render, each story's `play` interactions and assertions, and accessibility checks. It runs as browser tests and exits on its own. In Vitest watch mode, standalone Vitest runs start the configured `storybookScript` (`pnpm storybook`) on port 6006 if Storybook is not already running. For focused feedback while editing, `pnpm exec storybook tools test run --changed` tests stories affected by uncommitted changes, and `pnpm exec storybook tools test run src/test/stories/Components.stories.tsx` runs one story file (positional paths populate the `files` argument; `--files` and `--stories` accept JSON arrays). Run browser test commands sequentially rather than in parallel, because they start Chromium and their own browser test server.
- `pnpm test` is separate: it runs Sandy's import-boundary checks plus the app browser interaction and axe suite under `src/test`. Run both when changing shared UI or feature behavior.
- `pnpm build-storybook` creates the production static bundle in `storybook-static/`. The directory is generated and ignored by Git. Serve it locally with `python3 -m http.server 8080 -d storybook-static` and open `http://localhost:8080`; opening `storybook-static/index.html` through `file://` can block ES modules.
- `pnpm lint` checks the module boundaries, feature documentation, lint, and types; `pnpm build` type-checks and builds the app.

CI runs `pnpm build-storybook` in the frontend job after `pnpm build`, and runs `pnpm test:storybook` in the accessibility job after `pnpm test`, reusing the cached Chromium.

## Contributing a story

Add named stories under `src/test/stories/`, following the existing files: shared controls, tokens, and icons at the top level and window flows grouped under `src/test/stories/windows/`. Storybook discovers `src/**/*.stories.tsx` and `src/**/*.mdx`; the standalone overview lives in `src/test/stories/Introduction.mdx` and is not generated from the stories, so update it when sidebar groups or representative flows change.

- **Use real UI.** Render the actual component or feature screen with shared components and styles rather than look-alike copies.
- **Cover visible states.** Give each state worth reviewing a named export: loading, empty, error, disabled, open dialogs, and compact-window variants for window-level changes, such as **Empty Secrets**, the Dashboard **Add Server** picker, and Updates **Download Progress**. Add the `autodocs` tag to sections that should have a Docs page and a component description.
- **Keep story IDs stable.** Storybook derives IDs from the title and export name (`Components` + `Buttons` becomes `components--buttons`). Renaming a group title or export changes its URL and breaks links; update any references in the same change.
- **Drive with `play` and assert.** Use `userEvent` and `within` from `storybook/test` with `expect` assertions to reach and verify the intended UI. Do not rely on fixed delays. Scroll targets in scrollable dialogs or panes into view before interacting, and remember dialogs can portal outside the canvas into `document.body`; scope queries to `canvasElement.ownerDocument.body` when needed.
- **Use synthetic data only.** Never put real credentials, tokens, personal data, private hostnames, or real user paths in stories, fixtures, overrides, or screenshots. Extend the synthetic fixtures in `src/test/mode` and `src/test/fixtures`.
- **Check accessibility and compact layouts.** Confirm the Accessibility panel has no violations, inspect window stories at the Main and Compact viewports, and verify interactive states in live Storybook for focus, hover, and reduced motion.
- **Account for TypeScript 7 docgen.** Automatic prop extraction is disabled (`docgenServer: false` and `typescript.reactDocgen: false`) because TypeScript 7 does not expose the compiler API Storybook's docgen needs. Props tables are not generated from component types; document props through story `args` and `argTypes` or manually in MDX.
- Keep this guide current when Storybook behavior, addons, viewports, or checks change.
