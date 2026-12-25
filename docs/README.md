# Sandy documentation

These documents describe how Sandy behaves and what each part of the app is responsible for. They are written for people changing the app: they focus on user-visible behavior, invariants that must survive refactors, and where the important edge cases live.

The [project README](../README.md) is the starting point for people installing and using Sandy.

The [website guide](website.md) covers the public download page and GitHub Pages deployment.

## Architecture

[Architecture](architecture.md) covers the overall shape of the app: the React frontend, the Tauri desktop shell, the boundary to the `sbx` CLI and GitHub, and how features communicate. Feature documents deliberately describe behavior rather than file layout.

Sandy is organized into feature slices. Each feature owns its components, hooks, and local styles, and exposes a small public API from its feature folder (`src/features/<name>/index.ts`) for other features and the app shell. Shared domain types and the clients that talk to the outside world live outside the slices; features depend on those APIs rather than on each other's internals.

## Feature guides

| Guide | What it covers |
| ----- | -------------- |
| [Setup](features/setup.md) | First-run setup window, installing the CLI, signing in, SSH access, and the one-time clipboard image-paste tip. |
| [Dashboard](features/dashboard.md) | The sandbox list, polling and refresh, lifecycle actions, removal, and the setup banner. |
| [Create](features/create.md) | Review saved sources, choose an agent, add or update individual mixins, pick MCP servers, and save or launch a template. |
| [Connect](features/connect.md) | Opening a sandbox in a terminal, or connecting an editor over SSH. |
| [Templates](features/templates.md) | Saved environment templates: browsing, launching, editing, warnings, and deletion. |
| [MCP servers](features/mcp.md) | Browse the catalog, add custom servers, sign in, manage access in sandboxes and templates, and remove registrations. |
| [Settings](features/settings.md) | Kit providers, secrets, sandbox settings, and the diagnostic log. |
| [Updates](features/updates.md) | Update checks, download and install flow, restart, and the rail's update shortcut. |

## Invariants shared by all features

- **The `sbx` CLI is the source of truth.** Sandbox names, states, agents, workspaces, settings, and secrets come from the installed CLI. The catalog combines configured providers with Sandy's built-in agent shortcuts.
- **Discovery enablement and launch trust are separate.** A provider's enabled switch decides what Create discovers; launching its kits checks the sandbox's `kit.allowedSources` trust list. Disabling a provider never revokes trust.
- **Setup and dashboard refresh independently.** The dashboard refreshes its list every five seconds and on focus. Setup checks run at startup, on setup-window focus, after setup actions and on request.
- **Destructive actions are confirmed.** Removing a sandbox deletes its internal files; deleting a template removes its saved file. Both dialogs say exactly what survives.
- **Write-only secrets stay write-only.** Stored credential values are replaced, never displayed, and values never reach command-line arguments or the diagnostic log.
- **Creating a template never overwrites a file.** Editing rewrites the template's existing file in place.
- **A failed check is not an empty result.** For example, an unreadable sandbox list reports an error, and an unavailable sign-in check is distinct from a confirmed sign-out. Optional metadata can be absent, and a malformed kit does not hide the rest of the catalog.

## Testing

`pnpm test` runs the import-boundary tests in Node and the model mapping and UI tests in Chromium. The browser harness mounts the real app with Tauri commands answered by fixtures for WCAG 2.1 AA scans, interaction tests, and failure cases.

To preview the app and reproduce states in a browser against synthetic fixtures, see [Testing mode](testing-mode.md).

Use [Storybook](storybook.md) to browse the live design tokens, components, and window states.

Both browser test commands use Playwright's Chromium binary. Install it once on each machine, and again after upgrading Playwright (`--with-deps` on Linux if system libraries are missing):

```bash
pnpm exec playwright install chromium
```

```bash
pnpm test
pnpm test:storybook
```

`pnpm test:storybook` runs the Storybook stories as browser tests in Chromium for smoke rendering, `play` interactions, and WCAG 2.1 AA accessibility checks. CI builds Storybook in the frontend job and runs these story checks in the accessibility job after `pnpm test`. For focused feedback while editing, run `pnpm exec storybook tools test run --changed`.

Check module boundaries, feature documentation, lint, types, and the production build:

```bash
pnpm lint
pnpm build
```

Rust checks run from `src-tauri`. Parser and validation modules keep unit tests beside them; use the same lint gate as CI:

The Release Please bot's version-only PR runs the Linux Rust checks. The detector requires exactly the changelog, manifest and Tauri config, agreeing versions, and no other edits to either JSON file. Changes to Cargo files, updater settings or any extra path retain the normal matrix. Check this by comparing a generated release PR with a manual full run.

```bash
cargo fmt --all -- --check
cargo clippy --workspace --all-targets -- -D warnings
cargo check --workspace --all-targets --locked
cargo test --workspace --locked
```

Each feature guide ends with scenarios worth covering. Behavior that depends on a real daemon, browser OAuth, a platform terminal, or a signed update should also be smoke-tested manually on macOS, Windows, and Linux.
