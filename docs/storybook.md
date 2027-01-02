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
- **Components** groups shared component stories by design function: **Actions**, **Inputs**, **Selection**, **Identity**, **Feedback** and **Layout**. Each family has a Docs sheet, and each component has one story with an editable **Playground** at the top synced with Controls plus an **Examples** section below displaying every variant and state side by side (including closed, open, and empty dropdowns). Choose **Try** on any example to load it into the playground.
- **Windows** mounts real Sandy feature UI against the in-memory [testing mode](testing-mode.md) bridge. Each of **Setup**, **Dashboard**, **Create**, **Connect**, **Templates**, **MCP servers**, **Settings**, and **Updates** has a Docs page. **Tested properties** lists the rules exercised on both targets, **Live states** links to each example including nested flows from Storybook's index, and **How it works** renders the behavior from the feature guide. If the index is unavailable, the sidebar still lists the nested examples. The two directions for attaching MCP servers are **Dashboard → Add Server** and **MCP servers → Access → Add to Sandbox**.
- Fixtures and handlers reset per story. Setup and the main window share a bridge during handoff. Pending reads are released on teardown so that a loading story cannot keep the next story waiting. Module-level session state can persist across story switches; Updates handles both the initial automatic check and subsequent manual checks.

The desktop shell uses warm off-white surfaces, dark ink, and a clay accent for the main action. Styling uses a token-only Tailwind CSS v4 theme (`src/styles/theme.css` mapped via `src/styles/tailwind.css` with `--*: initial;`) and `@ui-sdk/react` headless primitives behind shared components in `src/common/components/`. Status always has a text label. Prefer the shared button, panel, field, and type components. Motion should explain a transition or confirm an action; verify interactions with reduced motion enabled so no information depends on movement.

## Storybook UI

- **Docs / autodocs** tabs render the Introduction MDX page or an auto-generated page for tagged sections. Foundations and Components show each story once with its description and canvas. Window examples open individually so they have their own desktop bridge, dialogs and keyboard handling.
- **Controls** edits component arguments live. In **Inputs → Text**, change `value`, type in the canvas, then reset Controls. The two views should stay in sync. Window stories use the actual app controls and Foundations reads the design system directly.
- **Properties** works like the Accessibility panel: it runs live UI checks on the active story and groups results into **Violations** and **Passes** (plus **Not run** on window stories that also own interactive fast-check journeys or fuzzers), with a live violation badge on the tab, expandable rule details, element highlighting, jump-to-element, and a rerun control. Component stories show only their own rules plus global layout rules (such as even spacing), and window stories show rules matching rendered elements plus any interactive checks whose entry story is that exact story. In development mode, interactive checks include a **Run** button and update live; static builds include the rules and CLI commands.
- **Actions** logs callbacks passed as story args wrapped with `fn()`. The **StatusStrip** story wires its **Try again** action this way, so clicking it records the call and its arguments in the panel.
- **Interactions** shows the steps and timing of a story's `play` function, with stepping and replay controls.
- **Accessibility** runs axe in the preview for WCAG 2.1 AA using the same rule set and Chromium exclusions as `src/test/axe.ts`. `parameters.a11y.test` is `"error"`, so violations fail the story tests as well as appearing in the panel.
- **Viewport** offers Sandy's real window sizes from `src-tauri/tauri.conf.json`: **Main window** (1280 × 820), **Compact window** (600 × 480 minimum main window), **Setup window** (720 × 640), and **Splash window** (300 × 300). Switch viewports on the same story to compare layouts. Setup selects its native size. Compact Inspector and the Create launch failure pin Compact because the interaction or regression depends on that size.
- **Backgrounds** switches the canvas among the Sandy palette surfaces; **Paper** is the default and an 8px grid overlay is available for alignment checks.
- **Theme** applies the Sandy palette to the Storybook manager and docs pages; Sandy typography loads in the preview and docs where the app styles are imported, while the manager uses the system fallback font. Story order is fixed as Introduction, Foundations, Components, then Windows; Foundations and Components follow the order listed above, and Windows keeps its flow order with existing story order within each group.

## Local checks

```sh
pnpm storybook
pnpm test:storybook
pnpm build-storybook
```

- `pnpm test:storybook` runs every story as Vitest browser tests in Chromium: a smoke render, each story's `play` interactions and assertions, and accessibility checks. In watch mode, standalone Vitest starts `pnpm storybook` on port 6006 if needed. For focused feedback while editing, `pnpm exec storybook tools test run --changed` tests stories affected by uncommitted changes, and `pnpm exec storybook tools test run src/common/components/TextField.stories.tsx` runs one story file.
- `pnpm test` is separate: it runs Sandy's import-boundary checks plus the app browser interaction and axe suite under `src/test`. Run both when changing shared UI or feature behavior.
- `pnpm build-storybook` creates the production static bundle in `storybook-static/`. The directory is generated and ignored by Git. Serve it locally with `python3 -m http.server 8080 -d storybook-static` and open `http://localhost:8080`; opening `storybook-static/index.html` through `file://` can block ES modules.
- `pnpm lint` checks the module boundaries, feature documentation, lint, and types; `pnpm build` type-checks and builds the app.

CI runs `pnpm build-storybook` in the frontend job after `pnpm build`. The accessibility job runs `pnpm test:ci` for the two Vitest browser projects, then checks three generated examples per property per target with seed `2027`.

## Property-based checks

The tests exercise the rendered UI in three ways:

- **Live UI checks (invariants)** describe what must always hold when a component is present. For example, Sandy shows at most one notification, a disabled dropdown cannot open or change value, modal focus cannot land on a background control, anchored menus stay inside the viewport and close when their trigger leaves view, at most one spinner runs per action surface, dialog close buttons stay visible, and pages/dialogs/toasts/headers avoid horizontal overflow. The preview checks these automatically after each story render and reports passes and violations to the **Properties** panel (and fails `pnpm test:storybook` on violations). Interactive fast-check runs also verify them on entry, after each step, and at the end.
- **UI fuzzing** starts from one real window in each feature. fast-check generates up to 30 actions per case. Playwright hit-tests the current screen before each pointer action, so opening a dialog or switching pages changes the choices for the next step. It clicks, double-clicks, hovers, enters text, sends keys, scrolls visible containers and resizes (including weighted 600 × 480 compact windows), checking the invariants after each step. A blank window or uncaught page error fails the case. The failing trace shows which controls the generated actions reached.
- **Focused journeys** generate inputs and action sequences for specific outcomes that random exploration might miss. For example, **Settings → Credentials → Saving Secret** holds a write pending and tries to change both dropdowns; **Dashboard → Lifecycle → Stop Failed** injects a command failure and checks that retry and resize leave the diagnostic in the viewport.

The spacing rules use CSS pixels. Standard boxed buttons have 8 px vertical and 16 px horizontal padding; small buttons use 5 and 12 px. Icon and text buttons, split actions and toolbar controls have their own insets. Standard action rows own the 8 px gap, without additional button margins. Fixed gaps and positive margins use even pixels; auto margins and negative optical corrections are exempt. Chromium’s CSS Typed OM distinguishes auto margins from fixed values. Browsers without it skip the typed spacing checks in the interactive preview.

In `pnpm storybook`, use the global **Run tests** button in the sidebar. The **UI properties** provider runs five cases per rule against the live preview alongside Storybook's component tests. It uses a fresh random seed and isolated Chromium contexts. The count updates as rules finish. Select the corresponding story’s **Properties** tab to see its results or run a single rule. A failed check shows the counterexample and replay command there. Browser startup failures also appear there; install Playwright Chromium if missing. The live provider uses the development server's port and requires no separate build.

Use the CLI to compare the testing-mode app with the static Storybook build or replay a failure:

```sh
pnpm test:properties
pnpm test:properties app
pnpm test:properties storybook
pnpm test:properties both suggestions
pnpm test:properties both fuzz
FC_RUNS=50 pnpm test:properties app fuzzSettings
FC_SEED=2027 FC_RUNS=3 pnpm test:properties
```

The default is `both` with five generated cases per check and a fresh random seed. The optional second argument is `fuzz` for all starting windows or a check ID from **Windows → [section] → Docs**. The command starts its own loopback servers: Vite with a testing preset for the app, and a fresh `pnpm build-storybook` served as a static preview for Storybook. It needs the same Playwright Chromium installation as the browser tests. No other servers need to be running.

fast-check generates values and action sequences. The same seed drives both targets. Each example and shrink gets a new Chromium context so fixtures, dialogs, remembered connection methods and the update session cannot leak. The app enters via real navigation; Storybook opens the specified window in `iframe.html` and waits for its `play` result. The same Playwright assertions then drive both. A failure prints the counterexample and a replay command with `FC_SEED`, `FC_RUNS`, `FC_PATH`, target and property. Copy it before editing a generator: a path is specific to the generator and seed.

A full CLI Storybook property run checks every component’s Controls and Properties tabs (confirming zero violations and only component-owned plus global rules), checks every window entry story’s Properties tab for its interactive checks, and opens every Windows Docs page to verify live story links and displayed rules. Each window section needs at least one property. A focused run with a rule ID skips the catalogue check.

The tested rules are a subset of the behavior described in the guides. They exercise the browser UI with synthetic data. They cannot verify native window management, a real daemon, credential storage, or a signed installation.

## Contributing a story

Keep each story and property beside the code it exercises. For example, `src/common/components/Toast.tsx`, `Toast.stories.tsx` and `Toast.properties.ts` live together. Window stories belong beside their page, step, dialog or pane in `src/features/<feature>/components/`. Token and theme foundations live beside `src/styles/theme.css`. The standalone overview, shared rendering helpers and catalogue index live in `src/test/stories/`.

- **Use real UI.** Render the actual shared component from `src/common/components` (such as `Button`, `Badge`, `Banner`, `Dialog`, `Drawer`, `Field`, `StatusPill`, `Skeleton`, `Panel`, `EmptyState`, `Steps`, `SegmentedControl`, `LinkRow`, `Progress`, `ActionBar`, `CommandCopy`, `DescriptionList`, and `Disclosure`) or feature screen rather than look-alike copies.
- **Keep one story per component.** Use `specimen` with typed defaults, behavior rules, a render function, and an `examples` map so each component shows a modifiable Playground at the top with Controls and all variants/states underneath (including open, closed, and empty dropdown states). Keep `BootSplash` isolated because transparent mode mutates `documentElement`. Keep one `autodocs` page per window feature, with its main journey and property entry stories at that level and supporting flows grouped under `Windows/Feature/Flow`.
- **Keep story IDs stable.** Storybook derives IDs from the title and export name (`Components/Inputs` + `Text` becomes `components-inputs--text`). Files with the same family title and `autodocs` tag share a Docs sheet. Keep `.storybook/order.ts` in sync for the sidebar and sheets, and `.storybook/main.ts` for window flows.
- **Write invariants beside the stories.** In `<Component>.properties.ts`, use `always({ id, title, rule, components, selector, check })` with a short title, rule description, owning component story slugs (empty for global rules), optional CSS selector for highlighting, and a self-contained browser check returning `{ checked, violations }`. Register it in `src/test/properties/invariants.ts`. The same function runs directly in the preview and via Playwright in the app, so keep its DOM queries and constants inside the function. Put narrative guidance in the specimen so it renders in Docs.
- **Keep journeys focused.** Put window generators and assertions in `<Component>.properties.ts`. Keep their titles, entry stories, and rule descriptions in the adjacent `<Component>.rules.ts` so Storybook can show them without loading Node dependencies. Register the check in `src/test/properties/checks.ts` and the description in `src/test/stories/properties.ts`. Teach `prepareApp` in `src/test/properties/prepare.ts` to reach the same state. Run both targets, then check the rule on its entry story's Properties tab and on the window Docs page.
- **Drive with `play` and assert.** Use `userEvent` and `within` from `storybook/test` with `expect` assertions to reach and verify the intended UI. Do not rely on fixed delays. Scroll targets in scrollable dialogs or panes into view before interacting, and remember dialogs can portal outside the canvas into `document.body`; scope queries to `canvasElement.ownerDocument.body` when needed.
- **Use synthetic data only.** Never put real credentials, tokens, personal data, private hostnames, or real user paths in stories, fixtures, overrides, or screenshots. Extend the synthetic fixtures in `src/test/mode` and `src/test/fixtures`.
- **Check accessibility and compact layouts.** Confirm the Accessibility panel has no violations, inspect window stories at the Main and Compact viewports, and verify interactive states in live Storybook for focus, hover, and reduced motion.
- **Account for TypeScript 7 docgen.** Automatic prop extraction is disabled (`docgenServer: false` and `typescript.reactDocgen: false`) because TypeScript 7 does not expose the compiler API Storybook's docgen needs. Props tables are not generated from component types; document props through story `args` and `argTypes` or manually in MDX.
- Keep this guide current when Storybook behavior, addons, viewports, or checks change.
