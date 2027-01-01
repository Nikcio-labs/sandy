# Architecture

Start with the [guide for the feature](README.md#feature-guides) you are changing. For example, opening a sandbox belongs to Connect; selecting the sandbox and handing it to Connect belongs to Dashboard.

## Adding a feature

1. Make `src/features/<name>/index.ts` the public entry point. Export the page, dialog, provider or hook a caller needs by name. Keep the components, state, effects, styles and workflow behind that entry point. Initialize resources on mount, and clean up listeners, timers and pending work on unmount.
2. Mount the entry point in `src/App.tsx`, `src/main.tsx` for a window, or another feature when it owns the surface. The shell handles navigation and cross-page handoffs. Pass intent up via callbacks rather than importing a parent. For example, Templates reports a launch to the shell; Dashboard waits for the CLI to list that name before inspecting it.
3. Use `src/common` for reusable UI and hooks, `src/styles` for shared tokens and base styles, and `src/domain` for Sandy models and operations. Keep single-feature helpers in the slice. Import other slices through `../<name>` rather than reaching into their components or hooks. Keep [stories and UI properties](storybook.md#contributing-a-story) beside the component or stylesheet they cover. They can use the shared harness in `src/test`; production code cannot import stories, rule definitions, property checks or test helpers.

## Styling and UI primitives

Sandy styles the app with token-only Tailwind CSS v4. `src/styles/theme.css` defines the visual identity tokens (colors, typography, spacing, radii, shadows, motion, focus, and breakpoints) on `:root`. `src/styles/tailwind.css` clears Tailwind's built-in theme with `@theme { --*: initial; }` and maps only Sandy's tokens inside `@theme inline { ... }`, so default Tailwind colors, radii, or shadows are never exposed. `src/styles/base.css` holds element baselines inside `@layer base`, including native `<progress>` pseudo-elements, `<dialog>` transition styles, and `prefers-reduced-motion` rules. `src/styles/index.css` imports only `theme.css`, `tailwind.css`, and `base.css`; the only remaining dedicated stylesheets are `BootSplash.css` (SVG splash keyframes), `ChangelogDialog.css` (sanitized Markdown HTML typography), and `YamlEditor.css` (CSP grid-area synchronized `<pre>`/`<textarea>`/caret mirror and syntax highlight tokens).

Shared components in `src/common/components/` compose classes with `cn` (`src/common/lib/cn.ts`, wrapping `clsx` and a token-aware `tailwind-merge` config) and `class-variance-authority` (`cva`), with `data-slot` attributes and shadcn-style composition. Interactive headless primitives use `@ui-sdk/core` and `@ui-sdk/react` (starting with `Button` and `SwitchField`). Reusable base primitives (`Field`, `StatusPill`, `Skeleton`, `Drawer`, `OptionCardBody`, and `OptionCardTitle`) and layout helpers (`ActionBar`, `ActionGroup`, `SectionHeader`, `StatusLine`, `HelpText`, `FieldGrid`, `Fieldset`, `DescriptionList`, `Disclosure`, and `CommandCopy`) let feature slices stay focused on layout and state.
4. Write `docs/features/<name>.md`, link it in [the index](README.md), and run the [checks](README.md#testing). Keep the guide current as behavior evolves.

## Where a provider change belongs

| Boundary | Owns | Example |
| --- | --- | --- |
| `src-tauri/external` (`sandy-external`) | Native clients, command arguments, provider payloads and file formats. No Tauri or application dependency. | `sbx ls --json` reports `status` and an array of `workspaces`. |
| `src-tauri/src` | Mapping, validation, application policy and persistence. | `sbx` maps a row to `SandboxInfo` with a state and the workspace paths the CLI reported. `environments` decides whether to resume an existing sandbox or create one. |
| `src-tauri/src/commands` | Feature-specific Tauri handlers. Register names once in `mod.rs`; use `helpers` to log outcomes and offload blocking work. | Dashboard exposes `sandboxes`; Templates sends launch progress over a channel. |
| `packages/external` (`@sandy/external`) | Desktop SDK bindings. No React or Sandy workflows. | The updater emits SDK-specific download events. |
| `src/domain/ipc` | Private command names, arguments, channels and serialized responses. | A saved template arrives with a `kit_version` field. |
| `src/domain` | Application models, mapping and shared operations. | `toSavedTemplate` exposes `kitVersion`; `toCatalog` excludes malformed or duplicate kits and reports the count. |
| `src/common/platform.ts` | The app-facing desktop API. | Converts updater events into phases and byte counts. |
| `src/features` | User interactions, presentation and orchestration. | Updates accumulates bytes and decides when to offer restart. |

Use the provider's field names, optionality and nesting in its wire types. Convert at the edge to an independently owned application model. An absent value must remain distinguishable from a negative verdict. For example, an unavailable authentication check is not a sign-out. Test real payload shapes, optional fields and failure cases at that boundary. UI fixtures should describe Sandy's contract, not GitHub or CLI responses.

## Command capabilities

Tauri enforces the ACL on custom commands only when the app declares an ACL manifest. `src-tauri/build.rs` declares every command registered in `src-tauri/src/commands/mod.rs`, so tauri-build generates an `allow-<command>`/`deny-<command>` permission for each. The capability files in `src-tauri/capabilities/` grant those permissions per window: `main` gets every command except the setup-window-only ones (`reveal_main`, `close_splash`, `quit_app`, `open_installer_terminal`, `setup_ssh`, `login`), `setup` gets only those six plus the shared `check_setup`, and `splash` gets none. A new command needs its name in both `commands::handlers()` and the `COMMANDS` list in `build.rs`, plus an `allow-*` grant in every window that invokes it; otherwise the runtime rejects the call. The main and setup windows are borderless and drag by a `data-tauri-drag-region` header, so both grant `core:window:allow-start-dragging`; `core:window:default` does not include it. `src-tauri/tests/app_command_capabilities.rs` fails when a window's grants drift from these sets or it loses the drag permission. Plugin permissions are separate and keep their existing scopes.

Cargo builds the external crate independently of Sandy. Clippy blocks direct process creation in the application. `pnpm lint` applies type-aware Oxlint rules, checks cycles and import boundaries (including re-exports and dynamic imports), and checks each feature for a public API and linked guide. Both workspaces run in CI.
