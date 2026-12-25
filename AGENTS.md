# Sandy

A desktop app for [Docker Sandboxes](https://docs.docker.com/ai/sandboxes/) with guided setup, reusable environment templates, and local sandbox management, powered by the `sbx` CLI. The frontend is React + TypeScript (Vite), the desktop shell is Tauri 2 (Rust), and the package manager is pnpm.

## Before you start

Always pull the latest version of `main` before starting any work, and base your changes on it:

```bash
git fetch origin main
```

Work in a git worktree placed under `.worktrees/`, and keep the base directory checked out on an up-to-date `main`.

When maintaining open PRs, refresh branches that have conflicts, need an upstream fix, or are about to merge. Batch other updates after a series of merges settles rather than merging each new `main` commit into every branch. For runner allocation or package download failures, use **Re-run failed jobs** on the existing run instead of pushing a new commit.

## Documentation

- Start with the [feature index](docs/README.md) and [architecture](docs/architecture.md). Read the relevant guides before changing behavior.
- Every `src/features/<name>/` needs a public `index.ts` and a matching `docs/features/<name>.md` linked from `docs/README.md`. Create, rename, or remove all three together. A change to an existing feature must update its guide in the same PR whenever behavior, dependencies, constraints, or verification steps change. Document backend-only changes in the affected guides too.
- Describe what users can do, edge cases and failures, which data is authoritative, dependencies, and how to verify the behavior. Document intended behavior, not a change log or a file inventory. Keep the installation README approachable for non-technical users.
- Run `pnpm lint`, `pnpm build`, and `pnpm test`. For Rust changes also run the workspace checks in [docs/README.md](docs/README.md).
- For UI changes, use [verify-sandy](.agents/skills/verify-sandy/SKILL.md) to exercise the affected journeys in [browser testing mode](docs/testing-mode.md). Keep the skill's feature map in sync with navigation, labels, and expected results.
- [Commit Messages](agent-guidance/commit-messages.md) defines the Conventional Commits style and types. Read when writing commit messages.
- Do not hard-wrap prose in Markdown files or comments; keep each paragraph and list item on a single line.

## Module boundaries

- Keep a feature's initialization, components, hooks, local styles, and workflow in its slice. Compose features through their public exports; use callbacks for handoffs. Shared code must not import a feature.
- Keep clients, provider command syntax, and third-party wire types in `packages/external` (desktop SDK) or `src-tauri/external` (native clients). External code must not depend on app code. Map payloads to Sandy-owned models at the boundary, and test the mapping with representative provider data. Do not spread raw payloads into the UI.
- Add native handlers under `src-tauri/src/commands/` and register them in `commands/mod.rs`. Keep business decisions out of handlers and adapters.

## Code comments

Every comment must be relevant to a developer landing on the code 6 months later: it should explain why the code is the way it is (constraints, non-obvious behavior, gotchas) — not narrate what the code obviously does, not reference the current task, ticket, or conversation, and not state something the reader can see or easily infer from the code itself.

If a comment fails that test, omit it; when touching code with such comments, remove them. Temporary or conversational comments (e.g. "TODO: revisit after the migration", "this is a workaround for the bug I introduced above") do not belong in the repo.

## Shared components

Always attempt to reuse existing components and shared styles (buttons, badges, dialogs, banners, icons, and the like under `src/common` and `src/styles`) before creating new ones. If nothing fits, extend the existing component rather than adding a parallel one — shared cohesion in the app comes from every surface looking and behaving the same.

## Development

- Packages are pinned exactly, and installs reject anything published in the last 24 hours (`pnpm-workspace.yaml`, `minimumReleaseAge`) as supply-chain protection. Do not relax these settings or introduce loose version ranges.
- Releases use release-please (`.release-please-config.json`): Conventional Commit messages determine the next version and changelog, and published releases are built and attached automatically by the release workflows.
- The app talks to the local `sbx` CLI and Docker Sandboxes; sandbox names, states, agents, and workspaces always come from the CLI — never assume state the CLI has not reported.
- Keep documentation simple and up to date. The `README.md` is the main entry point for users of this project, and its audience is non-technical users with no knowledge of Docker Sandboxes or the `sbx` CLI.
