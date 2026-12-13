# Templates

Templates are reusable environment definitions saved on the computer — either created in Sandy or linked from an existing local `sbxenv.yaml` environment file. A template created in Sandy records the agent or workload, its mixins and pinned inputs, the workspace choice, and the generated environment file; a linked local file points directly at the user's file on disk without copying or modifying it. Launching a template creates a new sandbox — or resumes an existing one — from that starting point.

## Browsing

- The Templates page lists every readable saved template and linked local environment file with its name, agent, kit format version (or `Local file` for linked files), and workspace (or additional workspace count / `mountless`).
- **Add local file** opens a file picker to link an existing `sbxenv.yaml` (`.yaml` / `.yml`) into the Templates library without copying or modifying the file. The file must declare `schemaVersion: "1"` (or `1`) and an `agent`; if `name` is omitted, Sandy derives a default name from `<agent>-<directory>`. Duplicate paths are rejected.
- The count badge matches the number of readable templates. The refresh button reloads both the list and file warnings.
- Search matches name, agent, workspaces, and template file path.
- An empty library explains what a template is and offers **Create template** and **Add local file**. No search matches offers **Clear search**.
- Choose **Launch** directly in a row or select its name to open a frameless detail pane showing agent, kit format (or `Local file`), primary workspace (with a **Clone mode** badge when enabled), any additional workspaces (host path, optional container mount path, and **Read-only** badge), and file path. The pane pins a page-style header above the details with **Back to Templates** tucked above the template name and **Edit** (for templates created in Sandy) and **Launch** aligned on the right. Expand **Show saved YAML** to read or copy it. **Delete** (or **Remove** for linked local files) sits below those details. **Back to Templates** restores focus to the row. Launching from the row or the detail pane opens the launch pane described below.
- Copying YAML reports success; if clipboard access fails, the message tells the user to select the preview and copy it manually.

The page loads readable templates and warnings independently. A broken template file becomes a warning and never hides the other templates. If the list itself cannot be read, an error banner offers a retry. A failed warnings check is also shown separately, with its own retry.

## Launching

Launching an existing template opens a full-height pane, not a dialog. It uses the same pane structure as the Create wizard: a pinned page-style header with **Back to Templates**, the template name, and a subtitle, a scrolling stage for the launch details, and an action bar pinned to the bottom. While the CLI runs and after it succeeds, the form gives way to the console, which takes the remaining width and height exactly like the wizard's launch screen.

Details and the launch form show the [MCP server](mcp.md) names selected in **Review template**. Templates reference host registrations by name; the recipient of a shared file needs matching registrations. Neither server definitions nor credentials travel with the template.

Each selected name produces a three-minute `postCreate` command on the host. It runs `sbx mcp load` with the actual launch name (`$SBX_SANDBOX_NAME` on Unix, `%SBX_SANDBOX_NAME%` on Windows). Sandy normalizes its generated commands to the launch platform, including when overriding a name or dropping mounts. The CLI may ask for host command approval. Resuming skips creation and keeps the existing attachments. If creation fails after the sandbox exists, check the inspector and add missing servers there after fixing registration or sign-in.

The launch pane suggests a sandbox name from the template name, replacing spaces and unsupported characters with hyphens after the first letter or digit and limiting it to 128 characters. The name and workspace folder validate as you type, and **Launch sandbox** stays disabled while either is invalid. The user can choose a different name and, for a template with a primary workspace, a different folder. **Run without a workspace (mountless)** starts an isolated sandbox with no host mounts; for a template with additional workspaces it drops those mounts too. A template with only additional workspaces shows them and keeps them attached by default, with an opt-in **Run with no host workspaces (mountless)** choice; a template with no mounts says it is mountless. Verify the form gives way to console output during launch, returns on error, and stays hidden on success.

If the entered name already exists, the pane replaces the workspace choices with a summary and offers **Resume sandbox**. Resuming keeps the existing sandbox's agent, kits, and workspace; the template is not applied again and no environment is recreated.

For a new name, launch runs in the background, reports its phases (preparing, checking trusted kit sources, creating, starting, ready), and streams the CLI console output for environment creation and startup. A resume streams the `sbx run --detach` startup output too. Back, **Cancel**, and rail navigation are disabled while a launch is progressing. If the CLI stops reporting progress for fifteen minutes (a launch can legitimately spend ten minutes downloading images or tools), the pane treats the launch as stuck, shows a retryable error, and unlocks its controls; the command keeps running in the background, so check the sandbox list before launching the same name again.

- The console stays visible for the whole pane session: while creating, while starting, after a resume, and after a failure. A retry keeps the failed attempt's lines above the new attempt, so diagnostics are never lost.
- Success does not leave the pane. The header reports that the sandbox is ready or running again, and the console stays on screen until the user chooses **View sandbox** (which selects it on the dashboard) or **Close** (which returns to Templates).
- Each new launch of a Sandy-created template uses a separate YAML snapshot. Name and workspace overrides preserve other settings, including extra keys on a workspace object and the template's additional workspaces. An explicit mountless launch removes the primary workspace and every additional workspace from the snapshot. The saved template stays intact.
- Launching a linked local environment file never edits or copies over the original file and preserves relative paths from that file's directory (`workspace`, `additionalWorkspaces`, relative local `kits`, `${{ env.fileDir }}`, `${{ env.projectDir }}`, lifecycle hooks, etc.):
  - Default launches (including a custom sandbox name) pass the original file path directly to `sbx env create --force --name <name> <file>`.
  - Primary workspace overrides pass the original file followed by a minimal workspace overlay file (`sbx env create --force --name <name> <file> <override>`), preserving `workspace.clone` and extra workspace keys while every other relative path in the original file still resolves against its own directory.
  - Explicit mountless launches write a separate launch snapshot with mounts removed and relative kit paths and `${{ env.fileDir }}` / `${{ env.projectDir }}` resolved against the original file's directory.
- On a failure while creating or starting, the error stays in the pane with a retry. The environment file used for that launch is retained on disk and named in the error so the user can diagnose or retry without losing the template.
- A sandbox that was created but failed to start is not recreated on the next attempt; launching the same name resumes it.
- Launching a mountless template stays mountless. Gaining a primary workspace requires editing the template, so an accidental launch cannot mount a host folder that the saved environment was designed to avoid. Additional workspaces are template configuration: they stay attached unless the launch explicitly chooses a mountless launch, and adding or changing them requires editing the template.
- Sources for Git-hosted kits must be trusted. Launch checks the sandbox's `kit.allowedSources` list rather than a provider's enabled switch, so disabling a provider for discovery does not break existing templates. Local kit directories and `.zip` archives (absolute or relative to a local environment file) are verified on disk without requiring remote source trust. A missing repository is reported with a pointer to Settings → Kit providers; managed or administrator-locked policy is reported rather than overridden.
- Launching from the Create wizard (**Save & launch** or **Update & launch**) shows the live progress and completion message beside the status icon and stretches the CLI console across the remaining pane space, omitting saved YAML and file metadata. The panel stays until **View sandbox** or another explicit action.

## Editing and deleting

- **Edit** opens the Create wizard in edit mode for templates created in Sandy. Saving rewrites the template's existing file in place and keeps its location; the list reloads when the wizard reports a save. Linked local environment files are read-only in Sandy and hide **Edit** — edit them directly on disk instead.
- Editing refuses a template file that has been replaced by a symlink: Sandy never follows the link, so both the link and the file it points at are left untouched. The error asks the user to save a new template instead. A symlinked template directory that resolves inside the selected workspace is rejected by the same outside-the-workspace rule as a direct path.
- **Delete** (for Sandy-created templates) asks for confirmation, then permanently removes the saved template file and its library record. **Remove** (for linked local environment files) asks for confirmation, then removes only the library record while leaving the local file untouched on disk. Existing sandboxes created from either kind keep working because they already have their own environment data.
- A template file that is already missing can still be cleaned out of the library.
- Delete failures keep the dialog open with a retry. A delete that has not finished after 30 seconds is treated as a retryable failure and unlocks the dialog. Closing the delete dialog returns focus to a sensible control, including when the trigger button disappeared with the detail pane.

## Dependencies

- The template library: list, read details, save, update, delete, and warnings.
- Sandbox launch, including resume detection, workspace/mountless handling, source trust checks, and progress reporting.
- The Create wizard for new templates and edit mode; both launcher surfaces share the pane header, status tile, console, and pinned action bar so a launch looks the same whether it starts from a saved template or from **Save & launch**.
- The app shell, which hosts the launch pane beside Templates and preserves the list or open detail pane underneath until **Back to Templates** or **Close**.
- The dashboard, which receives a launched sandbox after **View sandbox**.

## Testing notes

- Save with two registrations and launch under another name. Check both attachments in the dashboard. Detach one, resume that name, and verify the removed server stays detached.

- The accessibility suite scans the template list, detail pane, launch pane, and delete dialog.
- Fixture tests should cover: an empty library, no search matches, unreadable-file warnings, warnings-check failure, copy success/failure, launch with a new name, resume of an existing name with locked workspace controls, launch failure with retained console output and a retry, success that waits for **View sandbox**, deletion success/failure, and a launch pane for templates with only additional workspaces (kept by default, dropped by an explicit mountless launch). Launching from the detail pane must return to that pane on **Back to Templates**, and launching from the list must return to the list.
- The launch console is visible while creating or starting and remains after success or failure. The create/update launch screen shows progress and completion status beside the icon and fills the remaining pane space with the console.
- Backend tests cover in-place updates, managed and custom paths, refusing overwrites and symlinked template files, deletion cleanup, stale records, mountless launches that drop every host mount, omitted workspace overrides that keep additional mounts, source trust checks, and the resume-without-recreate path. Run `cargo test --all-targets` from `src-tauri`.
