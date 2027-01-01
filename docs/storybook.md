# Storybook

Sandy's Storybook is a local, browser-only catalogue of the visual language, shared controls, and complete desktop flows. It runs without the Tauri shell, `sbx`, Docker Sandboxes, GitHub, or an update server. Use Node 26, install dependencies with `pnpm install --frozen-lockfile`, and run `pnpm storybook`; open `http://localhost:6006`. Stories and app source hot-reload. Changes under `.storybook/` require restarting the command. If port 6006 is busy, stop the other Storybook process or pass a different port to the CLI.

The browser tests (`pnpm test:storybook` and `pnpm test`) use Playwright's Chromium binary, which is installed separately from the npm packages. Install it once on each machine, and again after upgrading Playwright:

```sh
pnpm exec playwright install chromium
```

On Linux, add `--with-deps` if the browser's system libraries are missing (`pnpm exec playwright install --with-deps chromium`). Both CI projects run headless, so CI installs only the Chromium headless shell and its dependencies with `pnpm exec playwright install --with-deps --only-shell chromium`. The browser cache follows the installed Playwright version, runner OS and architecture. Install the full browser locally for headed runs.

## What the sidebar contains

- **Introduction** is the standalone MDX overview page. It links to representative stories and summarises the catalogue. The Docs addon uses `remark-gfm` for GitHub-flavoured Markdown. Check that **Windows** and **Using the Storybook UI** render as two-column tables with headers, links and inline formatting when changing the MDX setup.
- **Foundations** is a visual reference for the visual system from `src/styles/theme.css`, ordered as **Palette**, **Design Tokens**, **Typography**, and **Icons**. **Palette** groups every color token into **Neutrals & surfaces**, **Brand & accents**, and **Status & feedback**, with an automatic fallback group for new tokens; **Design Tokens** groups non-color tokens into **Typography**, **Spacing**, **Radii**, **Shadows**, **Motion**, **Focus**, and **Other tokens**, showing live specimens and resolved values with a fallback for new tokens; **Typography** presents labeled specimen rows naming each style, selector, and token or value for the page title, headings, body copy, action label, help text, meta label, inline code, code block, and link; **Icons** captions the count and registry source above a named tile grid of every icon in the shared registry.
- **Components** shows shared controls in isolation. Compare the labeled specimens, edit args in Controls and try stateful inputs. Examples include form feedback and locked fields, empty and open menus, both choice-card layouts, pane headers, every launch phase, and the main-window and transparent splash treatments. **How it works in the app** describes the component. **Tested in the app and Storybook** links to the real window exercising a property and gives the command to run it.
- **Windows** mounts real Sandy feature UI against the in-memory [testing mode](testing-mode.md) bridge. Each of **Setup**, **Dashboard**, **Create**, **Connect**, **Templates**, **MCP servers**, **Settings**, and **Updates** has a Docs page. **Tested properties** lists the rules exercised on both targets, **Live states** links to every named story in the section with its description, and **How it works** renders the user-facing behavior from the feature guide. Open a story to exercise the actual controls, including dialogs and nested panes. The two directions for attaching MCP servers are **Dashboard → Add Server** and **MCP servers → Add to Sandbox**.
- Fixtures and handlers reset per story. Setup and the main window share a bridge during handoff. Pending reads are released on teardown so that a loading story cannot keep the next story waiting. Module-level session state can persist across story switches; Updates handles both the initial automatic check and subsequent manual checks.

The desktop shell uses warm off-white surfaces, dark ink, and a clay accent for the main action. Status always has a text label. Prefer the shared button, panel, field, and type styles. Motion should explain a transition or confirm an action; verify interactions with reduced motion enabled so no information depends on movement.

## Storybook UI

- **Docs / autodocs** tabs render the Introduction MDX page or an auto-generated page for tagged sections. Foundations and Components show each story once with its description and canvas. Window examples open individually so they have their own desktop bridge, dialogs and keyboard handling.
- **Controls** edits story arguments live for stories that define args, such as avatar names, status copy, and headings. The preview configures color controls for arguments ending in `background` or `color` with preset swatches from the Sandy palette. Changes are per-story and can be reset from the panel.
- **Actions** logs callbacks passed as story args wrapped with `fn()`. The **StatusStrip** story wires its **Try again** action this way, so clicking it records the call and its arguments in the panel.
- **Interactions** shows the steps and timing of a story's `play` function, with stepping and replay controls.
- **Accessibility** runs axe in the preview for WCAG 2.1 AA using the same rule set and Chromium exclusions as `src/test/axe.ts`. `parameters.a11y.test` is `"error"`, so violations fail the story tests as well as appearing in the panel.
- **Viewport** offers Sandy's real window sizes from `src-tauri/tauri.conf.json`: **Main window** (1280 × 820), **Compact window** (600 × 480 minimum main window), **Setup window** (720 × 640), and **Splash window** (300 × 300). Responsive is the default so app windows fill the preview; Setup stories select the setup viewport automatically, compact variants explicitly set `compact`, and the Splash window remains available in the toolbar while the Splash story renders a bounded 300×300 splash preview.
- **Backgrounds** switches the canvas among the Sandy palette surfaces; **Paper** is the default and an 8px grid overlay is available for alignment checks.
- **Theme** applies the Sandy palette to the Storybook manager and docs pages; Sandy typography loads in the preview and docs where the app styles are imported, while the manager uses the system fallback font. Story order is fixed as Introduction, Foundations, Components, then Windows; Foundations and Components follow the order listed above, and Windows keeps its flow order with existing story order within each group.

## Local checks

```sh
pnpm storybook
pnpm test:storybook
pnpm build-storybook
```

- `pnpm test:storybook` runs every story as Vitest browser tests in Chromium: a smoke render, each story's `play` interactions and assertions, and accessibility checks. It runs as browser tests and exits on its own. In Vitest watch mode, standalone Vitest runs start the configured `storybookScript` (`pnpm storybook`) on port 6006 if Storybook is not already running. For focused feedback while editing, `pnpm exec storybook tools test run --changed` tests stories affected by uncommitted changes, and `pnpm exec storybook tools test run src/test/stories/Components.stories.tsx` runs one story file (positional paths populate the `files` argument; `--stories` takes a JSON array of story references). Run browser test commands sequentially rather than in parallel, because they start Chromium and their own browser test server.
- `pnpm test` is separate: it runs Sandy's import-boundary checks plus the app browser interaction and axe suite under `src/test`. Run both when changing shared UI or feature behavior.
- `pnpm build-storybook` creates the production static bundle in `storybook-static/`. The directory is generated and ignored by Git. Serve it locally with `python3 -m http.server 8080 -d storybook-static` and open `http://localhost:8080`; opening `storybook-static/index.html` through `file://` can block ES modules.
- `pnpm lint` checks the module boundaries, feature documentation, lint, and types; `pnpm build` type-checks and builds the app.

CI runs `pnpm build-storybook` in the frontend job after `pnpm build`. The accessibility job runs `pnpm test:ci` for the two Vitest browser projects, then checks three generated examples per property per target with seed `2027`.

## Property-based checks

```sh
pnpm test:properties
pnpm test:properties app
pnpm test:properties storybook
pnpm test:properties both suggestions
FC_SEED=2027 FC_RUNS=3 pnpm test:properties
```

The default is `both` with five generated cases per rule and a fresh random seed. The optional second argument is a rule ID from **Windows → [section] → Docs**. The command starts its own loopback servers: Vite with a testing preset for the app, and a fresh `pnpm build-storybook` served as a static preview for Storybook. It needs the same Playwright Chromium installation as the browser tests. No other servers need to be running.

fast-check generates values and action sequences. The same seed drives both targets. Each example and shrink gets a new Chromium context so fixtures, dialogs, remembered connection methods and the update session cannot leak. The app enters via real navigation; Storybook opens the specified window in `iframe.html` and waits for its `play` result. The same Playwright assertions then drive both. A failure prints the counterexample and a replay command with `FC_SEED`, `FC_RUNS`, `FC_PATH`, target and property. Copy it before editing a generator: a path is specific to the generator and seed.

A full Storybook property run also opens every Windows Docs page and checks the live story links, displayed rules and referenced component IDs. Each window section needs at least one property. A focused run with a rule ID skips the catalogue check.

The tested rules are a subset of the behavior described in the guides. They exercise the browser UI with synthetic data. They cannot verify native window management, a real daemon, credential storage, or a signed installation.

## Contributing a story

Add named stories under `src/test/stories/`, following the existing files: shared controls, tokens, and icons at the top level and window flows grouped under `src/test/stories/windows/`. Storybook discovers `src/**/*.stories.tsx` and `src/**/*.mdx`; the standalone overview lives in `src/test/stories/Introduction.mdx` and is not generated from the stories, so update it when sidebar groups or representative flows change.

- **Use real UI.** Render the actual component or feature screen with shared components and styles rather than look-alike copies.
- **Cover visible states.** Give each state worth reviewing a named export: loading, empty, error, disabled, open dialogs, and compact-window variants for window-level changes, such as **Empty Secrets**, the Dashboard **Add Server** picker, and Updates **Download Progress**. Add the `autodocs` tag to sections that should have a Docs page, with a component description and a description for each story.
- **Keep story IDs stable.** Storybook derives IDs from the title and export name (`Components` + `Buttons` becomes `components--buttons`). Changing a story's display `name` keeps its URL, but update the `storySorts` order list in `.storybook/main.ts` when that display name is listed; add new stories there too when they need explicit placement. Renaming a group title or export changes its URL and breaks links, so update any references in the same change.
- **Declare behavioral rules once.** Edit `src/test/stories/behavior.tsx` for component guidance and the corresponding `docs/features` guide for window behavior. For an executable rule add its text, entry story ID and related component slugs to `src/test/stories/properties.ts`. Add the typed generator and assertions to `src/test/properties/checks.ts` and teach `prepareApp` to reach the same starting state. Run both targets, then check the rule and links on the window Docs page and relevant component examples.
- **Drive with `play` and assert.** Use `userEvent` and `within` from `storybook/test` with `expect` assertions to reach and verify the intended UI. Do not rely on fixed delays. Scroll targets in scrollable dialogs or panes into view before interacting, and remember dialogs can portal outside the canvas into `document.body`; scope queries to `canvasElement.ownerDocument.body` when needed.
- **Use synthetic data only.** Never put real credentials, tokens, personal data, private hostnames, or real user paths in stories, fixtures, overrides, or screenshots. Extend the synthetic fixtures in `src/test/mode` and `src/test/fixtures`.
- **Check accessibility and compact layouts.** Confirm the Accessibility panel has no violations, inspect window stories at the Main and Compact viewports, and verify interactive states in live Storybook for focus, hover, and reduced motion.
- **Account for TypeScript 7 docgen.** Automatic prop extraction is disabled (`docgenServer: false` and `typescript.reactDocgen: false`) because TypeScript 7 does not expose the compiler API Storybook's docgen needs. Props tables are not generated from component types; document props through story `args` and `argTypes` or manually in MDX.
- Keep this guide current when Storybook behavior, addons, viewports, or checks change.
