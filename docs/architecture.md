# Architecture

Start with the [feature guide](README.md#feature-guides) for the area you are changing. Features expose behavior through `index.ts` and communicate through callbacks orchestrated by `src/App.tsx`.

```mermaid
%% title: Sandy boundary architecture
flowchart LR
  ui["Features & Common UI"] --> domain["src/domain"]
  domain --> ipc["IPC Commands"]
  ipc --> tauri["src-tauri/src"]
  tauri --> ext["sandy-external"]
  ext --> cli["sbx CLI, GitHub & FS"]
```

## Adding a feature

1. Export the public page, dialog, hook, or provider from `src/features/<name>/index.ts` and keep internals inside the slice.
2. Mount the feature from `src/App.tsx`, `src/main.tsx`, or its owning feature, passing navigation and handoffs up via callbacks.
3. Put reusable UI/hooks in `src/common`, tokens/base CSS in `src/styles`, and Sandy-owned models in `src/domain`. Colocate `*.stories.tsx`, `*.rules.ts`, and `*.properties.ts` beside their components; production code cannot import test code.
4. Add `docs/features/<name>.md`, link it from [docs/README.md](README.md), and run the [checks](README.md#checks-and-tools).

## Styling and UI primitives

- **Token-only Tailwind CSS v4.** `src/styles/theme.css` defines all design tokens on `:root`. `src/styles/tailwind.css` clears Tailwind defaults with `@theme { --*: initial; }` and exposes only Sandy tokens inside `@theme inline { ... }`.
- **Minimal custom CSS.** `src/styles/base.css` holds `@layer base` defaults (native `<progress>`, `<dialog>` transitions, reduced motion). Only three specialized stylesheets remain: `BootSplash.css`, `ChangelogDialog.css`, and `YamlEditor.css`.
- **Shared primitives.** Components in `src/common/components/` use `cn` (`src/common/lib/cn.ts`), `cva`, `data-slot`, and `@ui-sdk/react` (`Button`, `SwitchField`). Reuse `Field`, `StatusPill`, `Skeleton`, `Drawer`, `ActionBar`, `DescriptionList`, `Disclosure`, `CommandCopy`, and `SplitButton` rather than duplicating controls inside features.

## Provider boundaries

| Boundary | Owns | Example |
| --- | --- | --- |
| `src-tauri/external` (`sandy-external`) | Native clients, CLI arguments, wire types, and file formats (no Tauri/app dependency). | `sbx ls --json` shape. |
| `src-tauri/src` | Mapping, validation, policy, and persistence. | Mapping rows to `SandboxInfo`; deciding resume vs create. |
| `src-tauri/src/commands` | Tauri IPC handlers registered in `mod.rs` using `helpers`. | `sandboxes`, launch progress channels. |
| `packages/external` (`@sandy/external`) | Desktop SDK bindings with no React/Sandy logic. | Updater download events. |
| `src/domain/ipc` | Private command names, args, channels, and serialized responses. | Raw `kit_version` field. |
| `src/domain` | App-owned models, mapping, and shared operations. | `toSavedTemplate`, `toCatalog`. |
| `src/common/platform.ts` | App-facing desktop API. | Converting updater events to phases/bytes. |
| `src/features` | User interactions, presentation, and orchestration. | Update progress UI and restart prompt. |

Map third-party payloads to Sandy models at the boundary and preserve the difference between missing/unknown values and negative results (for example, an unavailable auth check is not a sign-out).

## Command capabilities

`src-tauri/build.rs` declares an ACL manifest for every command registered in `src-tauri/src/commands/mod.rs`. Capability files in `src-tauri/capabilities/` restrict access per window:

| Window | Allowed commands |
| --- | --- |
| `main` | Every command except setup-only (`reveal_main`, `close_splash`, `quit_app`, `open_installer_terminal`, `setup_ssh`, `login`), plus `core:window:allow-start-dragging`. |
| `setup` | The six setup-only commands, `check_setup`, and `core:window:allow-start-dragging`. |
| `splash` | None. |

Register new commands in both `commands::handlers()` and `COMMANDS` in `build.rs`, then grant `allow-*` only to windows that call them. `src-tauri/tests/app_command_capabilities.rs` enforces this. Clippy forbids direct process spawning inside the app crate, and `pnpm lint` enforces Oxlint, import boundaries, cycles, and feature docs.
