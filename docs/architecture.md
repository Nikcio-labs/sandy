# Architecture

Start with the [guide for the feature](README.md#feature-guides) you are changing. For example, opening a sandbox belongs to Connect; selecting the sandbox and handing it to Connect belongs to Dashboard.

## Adding a feature

1. Make `src/features/<name>/index.ts` the public entry point. Export the page, dialog, provider or hook a caller needs by name. Keep the components, state, effects, styles and workflow behind that entry point. Initialize resources on mount, and clean up listeners, timers and pending work on unmount.
2. Mount the entry point in `src/App.tsx`, `src/main.tsx` for a window, or another feature when it owns the surface. The shell handles navigation and cross-page handoffs. Pass intent up via callbacks rather than importing a parent. For example, Templates reports a launch to the shell; Dashboard waits for the CLI to list that name before inspecting it.
3. Use `src/common` for reusable UI and hooks, `src/styles` for shared tokens and primitives, and `src/domain` for Sandy models and operations. Keep single-feature helpers in the slice. Import other slices through `../<name>` rather than reaching into their components or hooks. Integration tests in `src/test` can mount individual surfaces.
4. Write `docs/features/<name>.md`, link it in [the index](README.md), and run the [checks](README.md#testing). Keep the guide current as behavior evolves.

## Where a provider change belongs

| Boundary | Owns | Example |
| --- | --- | --- |
| `src-tauri/external` (`sandy-external`) | Native clients, command arguments, provider payloads and file formats. No Tauri or application dependency. | `sbx ls --json` reports `status` and an array of `workspaces`. |
| `src-tauri/src` | Mapping, validation, application policy and persistence. | `sbx` maps a row to `SandboxInfo` with a state and workspace display string. `environments` decides whether to resume an existing sandbox or create one. |
| `src-tauri/src/commands` | Feature-specific Tauri handlers. Register names once in `mod.rs`; use `helpers` to log outcomes and offload blocking work. | Dashboard exposes `sandboxes`; Templates sends launch progress over a channel. |
| `packages/external` (`@sandy/external`) | Desktop SDK bindings. No React or Sandy workflows. | The updater emits SDK-specific download events. |
| `src/domain/ipc` | Private command names, arguments, channels and serialized responses. | A saved template arrives with a `kit_version` field. |
| `src/domain` | Application models, mapping and shared operations. | `toSavedTemplate` exposes `kitVersion`; `toCatalog` excludes malformed or duplicate kits and reports the count. |
| `src/common/platform.ts` | The app-facing desktop API. | Converts updater events into phases and byte counts. |
| `src/features` | User interactions, presentation and orchestration. | Updates accumulates bytes and decides when to offer restart. |

Use the provider's field names, optionality and nesting in its wire types. Convert at the edge to an independently owned application model. An absent value must remain distinguishable from a negative verdict. For example, an unavailable authentication check is not a sign-out. Test real payload shapes, optional fields and failure cases at that boundary. UI fixtures should describe Sandy's contract, not GitHub or CLI responses.

## Command capabilities

Tauri enforces the ACL on custom commands only when the app declares an ACL manifest. `src-tauri/build.rs` declares every command registered in `src-tauri/src/commands/mod.rs`, so tauri-build generates an `allow-<command>`/`deny-<command>` permission for each. The capability files in `src-tauri/capabilities/` grant those permissions per window: `main` gets all of them, `setup` gets only the setup and window-handoff commands its window needs, and `splash` gets none. A new command needs its name in both `commands::handlers()` and the `COMMANDS` list in `build.rs`, plus an `allow-*` grant in every window that invokes it; otherwise the runtime rejects the call. Plugin permissions are separate and keep their existing scopes.

## Webview navigation

Every window may navigate only to the app's own origin. A navigation-guard plugin rejects any other top-level navigation, so `main`, `setup` and `splash` cannot be replaced by remote `http(s)`, `data:` or `file:` content. Packaged builds allow the Tauri custom-protocol origins (`tauri://localhost`, `http://tauri.localhost`, `https://tauri.localhost`); debug builds also allow the Vite dev server at `http://localhost:1420`. If `build.devUrl` changes, update `is_allowed_origin` and its unit tests in `src-tauri/src/lib.rs` together.

This is a webview-level invariant, not a frontend convention: there is no CSP `navigate-to` directive, so a link, redirect or drag-and-drop anywhere in a trusted window could otherwise take over the whole chrome-less shell. IPC stays origin-gated, so remote content cannot invoke commands, but it could still present a spoofed app surface. New-window requests stay denied by Tauri's default `onNewWindow` policy; do not add allowances there.

Cargo builds the external crate independently of Sandy. Clippy blocks direct process creation in the application. `pnpm lint` applies type-aware Oxlint rules, checks cycles and import boundaries (including re-exports and dynamic imports), and checks each feature for a public API and linked guide. Both workspaces run in CI.
