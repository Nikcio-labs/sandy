# Sandy documentation

These guides document user-visible behavior, edge cases, and invariants for contributors changing Sandy. For end-user installation, start with the [README](../README.md). For the download site, see [Website](website.md).

## Feature architecture

```mermaid
%% title: Sandy layer flow
flowchart LR
  shell["App Shell"] --> features["Feature Slices"]
  features --> domain["Domain Models"]
  domain --> external["External Clients"]
  external --> sbx["sbx CLI & GitHub"]
```

Each slice under `src/features/<name>/` owns its UI, hooks, and local styles, exposing a narrow public API from `index.ts`. Slices never import each other's internals; cross-page handoffs go through callbacks in the app shell. See [Architecture](architecture.md) for module and ACL boundaries.

## Feature guides

| Guide | Covers |
| ----- | ------ |
| [Setup](features/setup.md) | First-run window, CLI install, Docker sign-in, SSH setup, and clipboard tip. |
| [Dashboard](features/dashboard.md) | Sandbox list, polling, lifecycle actions, removal, and setup banner. |
| [Create](features/create.md) | Provider selection, agents, mixins, MCP servers, workspaces, and saving/launching. |
| [Connect](features/connect.md) | Opening a running sandbox in Terminal, VS Code, or OpenCode Desktop. |
| [Templates](features/templates.md) | Saved and linked environment files, YAML editor, launching, and deletion. |
| [MCP servers](features/mcp.md) | Catalog presets, custom servers, OAuth sign-in, sandbox access, and OS credentials. |
| [Settings](features/settings.md) | Kit providers, write-only secrets, sandbox settings, and diagnostic logs. |
| [Updates](features/updates.md) | Update checks, install progress, changelog sanitization, and release signing. |

## Shared invariants

- **CLI is authoritative.** Sandbox names, states, agents, workspaces, settings, and secrets always come from `sbx`.
- **Enablement ≠ trust.** A provider's enabled switch controls discovery; `kit.allowedSources` controls launch trust.
- **Independent refreshes.** Dashboard polls every 5s and on focus; setup checks run at startup, window focus, actions, and retries.
- **Confirm destructive actions.** Removing a sandbox or deleting a template requires confirmation stating what survives.
- **Write-only secrets.** Credential values are replaced, never displayed, and never passed in argv or written to logs.
- **No silent overwrites.** Creating a template never overwrites an existing file; editing updates in place.
- **Errors are not empty results.** Failed reads stay distinguishable from empty lists or confirmed sign-outs.

## Checks and tools

Install Playwright's Chromium binary once (`pnpm exec playwright install chromium`; add `--with-deps` on Linux).

| Command | What it runs |
| ------- | ------------ |
| `pnpm lint` | Oxlint, import boundaries, and `check-features.mjs`. |
| `pnpm build` | TypeScript check and Vite production build. |
| `pnpm test` | Node boundary/signing tests and Vitest Chromium app tests. |
| `pnpm test:storybook` | Storybook smoke, `play`, WCAG 2.1 AA axe, and live invariant checks. |
| `pnpm test:properties` | fast-check journeys and UI fuzzing across [testing mode](testing-mode.md) and [Storybook](storybook.md). |
| `cargo fmt --all -- --check` | Rust formatting check (run from `src-tauri`). |
| `cargo clippy --workspace --all-targets -- -D warnings` | Rust lint check (run from `src-tauri`). |
| `cargo check --workspace --all-targets --locked` | Rust compile check (run from `src-tauri`). |
| `cargo test --workspace --locked` | Rust unit and integration tests (run from `src-tauri`). |

CI runs `pnpm test:ci` for both Vitest browser projects and `pnpm test:properties` with `FC_SEED=2027 FC_RUNS=3`. Smoke-test native daemon behavior, OAuth, platform terminals, and signed updates manually on macOS, Windows, and Linux.
