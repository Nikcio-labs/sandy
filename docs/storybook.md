# Storybook

Sandy's Storybook is a browser-only catalogue of tokens, shared components, and full desktop flows backed by the in-memory [testing mode](testing-mode.md) bridge. Run `pnpm storybook` (Node 26, `pnpm install --frozen-lockfile`) and open `http://localhost:6006`. Changes under `.storybook/` require restarting the server.

## Sidebar layout

| Section | Contents |
| --- | --- |
| **Introduction** | Overview MDX page with quick links, catalogue summary, and local commands (`remark-gfm` enabled). |
| **Foundations** | **Palette**, **Design Tokens**, **Typography**, and **Icons** generated from `src/styles/theme.css` and `Icon.tsx`. |
| **Components** | Six families (**Actions**, **Inputs**, **Selection**, **Identity**, **Feedback**, **Layout**). One story per component with an editable **Playground** plus **Examples** below. |
| **Windows** | Real feature UI for **Setup**, **Dashboard**, **Create**, **Connect**, **Templates**, **MCP servers**, **Settings**, and **Updates**, each with a Docs page containing **Tested properties**, **Live states**, and **How it works** (including Mermaid flow diagrams). |

Styling uses the token-only Tailwind CSS v4 theme (`src/styles/theme.css` + `src/styles/tailwind.css`) and `@ui-sdk/react` primitives. Fixtures reset per story; module-level update session state can persist across switches.

## Storybook panels

| Panel | Purpose |
| --- | --- |
| **Controls** | Edit component args live (`Try` on an example loads it into Playground). |
| **Properties** | Tabbed live check runner (**Violations** / **Passes**, plus **Not run** on window entry stories) with element highlighting, jump-to-element, expand/collapse, and rerun. Component stories show only their own rules plus global rules. |
| **Accessibility** | Runs WCAG 2.1 AA axe rules matching `src/test/axe.ts` (`parameters.a11y.test = "error"`). |
| **Interactions** | Steps through and replays `play` functions. |
| **Actions** | Records `fn()` callbacks passed as story args. |
| **Viewport** | Real window sizes from `tauri.conf.json`: Main (`1280×820`), Compact (`600×480`), Setup (`720×640`), Splash (`300×300`). |
| **Backgrounds** | Sandy surface swatches (default **Paper**) with an 8px alignment grid. |

## Property-based checks

```mermaid
%% title: Property-based testing pipeline
flowchart LR
  source["Storybook & App"] --> invariants["Live Invariants"]
  source --> journeys["Focused Checks"]
  source --> fuzz["UI Fuzzer"]
  invariants --> report["Properties Panel"]
  journeys --> report
  fuzz --> replay["Seed & Replay CLI"]
```

- **Live invariants** (`always()`): checked automatically on every story render and after every fuzzer step — notifications, errors, modal focus, close-button bounds, anchored menu visibility/bounds/tab order, single busy spinner per action surface, button padding/spacing, even spacing, horizontal overflow, progress bounds/no inline style, launch-console overlap, avatars, state labels, search/secret accessibility, headings, pane navigation, and boot splash status.
- **UI fuzzing** (`fuzz.ts`): runs up to 30 generated actions per case from each window feature — click, double-click, hover, edit, keypress, container scroll, and resize (weighted `600×480`). Blank windows or uncaught errors fail the case.
- **Focused checks** (`*.properties.ts`): targeted fast-check generators for prerequisite gating, pending sign-in navigation, lifecycle focus, inspector scroll reset, template navigation/deletion focus, YAML autocomplete containment, provider save-bar clearance, combobox focus-leave/tab order, disabled secret dropdowns, dialog focus traps, and updates.

Run `pnpm exec playwright install chromium` once (`--with-deps` on Linux), then:

| Command | Purpose |
| --- | --- |
| `pnpm test:storybook` | Run every story in Chromium (render, `play`, axe, and invariants). |
| `pnpm build-storybook` | Build static output to `storybook-static/`. |
| `pnpm test:properties` | Run all checks and fuzzers on both testing mode and static Storybook (plus full catalogue/Docs verification). |
| `pnpm test:properties both <id>` | Run one property ID (or `fuzz`) on both targets. |
| `FC_SEED=2027 FC_RUNS=3 pnpm test:properties` | Match CI's deterministic seed and run count. |
| `FC_SEED=<s> FC_RUNS=<n> FC_PATH=<p> pnpm test:properties <target> <id>` | Replay a shrunk counterexample verbatim. |

In dev Storybook, click **Run tests** in the sidebar to run interactive checks (5 runs each, fresh seed) against the live preview. Static builds show rule descriptions and CLI commands.

## Contributing a story

- Keep stories, rules, and properties beside their component (`Foo.tsx`, `Foo.stories.tsx`, `Foo.properties.ts`, and `Foo.rules.ts` for browser-safe window metadata).
- Render real shared components from `src/common/components/` and keep one `specimen()` story per component (isolate `BootSplash` because transparent mode mutates `documentElement`).
- Keep story IDs stable and update `.storybook/order.ts` (and `.storybook/main.ts` for window groups) when adding stories.
- Register invariants in `src/test/properties/invariants.ts`, focused checks in `src/test/properties/checks.ts`, metadata in `src/test/stories/properties.ts`, and app navigation in `src/test/properties/prepare.ts`.
- Drive stories with `userEvent`, `within`, and `expect` (no fixed delays), scroll targets into view, and query `canvasElement.ownerDocument.body` for portaled dialogs.
- Use synthetic data only. Verify zero axe violations at Main and Compact viewports.
- TypeScript 7 disables automatic docgen (`reactDocgen: false`, `docgenServer: false`); document props via story `args`/`argTypes` or MDX.
