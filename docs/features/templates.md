# Templates

Templates are reusable environment definitions saved on the computer. A template records the agent or workload, its mixins and pinned inputs, the workspace choice, and the generated environment file. Launching a template creates a new sandbox — or resumes an existing one — from that starting point.

## Browsing

- The Templates page lists every readable saved template with its name, agent, kit format version, and workspace (or `mountless`).
- The count badge matches the number of readable templates. The refresh button reloads both the list and file warnings.
- Search matches name, agent, workspace, and template file path.
- An empty library explains what a template is and offers **Create template**. No search matches offers **Clear search**.
- Selecting a row opens a detail pane with the agent and kit badges, workspace, template file path, the saved YAML, a copy action, and **Launch**, **Edit**, and **Delete**.
- Copying YAML reports success; if clipboard access fails, the message tells the user to select the preview and copy it manually.

The page loads readable templates and warnings independently. A broken template file becomes a warning and never hides the other templates. If the list itself cannot be read, an error banner offers a retry. A failed warnings check is also shown separately, with its own retry.

## Launching

The launch dialog starts with the template's name and workspace. The user can choose a different name and, for a workspace template, a different folder. **Run without a workspace (mountless)** is available for a workspace template and starts an isolated sandbox with no host folder.

If the entered name already exists, the dialog says it will **Resume** that sandbox and locks the workspace choices. Resuming keeps the existing sandbox's agent, kits, and workspace; the template is not applied again and no environment is recreated.

For a new name, launch runs in the background, reports its phases (preparing, authorizing kit sources, creating, starting, ready), and streams `sbx env create` console lines into the dialog. The dialog stays open while a launch is running; closing and cancelling are disabled while it is progressing. If the CLI stops reporting progress for fifteen minutes (a launch can legitimately spend ten minutes downloading images or tools), the dialog treats the launch as stuck, shows a retryable error, and unlocks its controls; the command keeps running in the background, so check the sandbox list before launching the same name again.

- On success the dialog closes and the dashboard selects the sandbox once the CLI reports it.
- Each new launch uses a separate YAML snapshot. Name and workspace overrides preserve other settings, including extra keys on a workspace object. The saved template stays intact.
- On a failure while creating or starting, the error stays in the dialog with a retry. The environment file used for that launch is retained on disk and named in the error so the user can diagnose or retry without losing the template.
- A sandbox that was created but failed to start is not recreated on the next attempt; launching the same name resumes it.
- Launching a mountless template stays mountless. Gaining a workspace requires editing the template, so an accidental launch cannot mount a host folder that the saved environment was designed to avoid.
- Sources for Git-hosted kits must belong to an enabled GitHub provider. Launching authorizes that repository in `kit.allowedSources`; managed or administrator-locked policy is reported as an error rather than overridden.

## Editing and deleting

- **Edit** opens the Create wizard in edit mode. Saving rewrites the template's existing file in place and keeps its location; the list reloads when the wizard reports a save.
- Editing refuses a template file that has been replaced by a symlink: Sandy never follows the link, so both the link and the file it points at are left untouched. The error asks the user to save a new template instead. A symlinked template directory that resolves inside the selected workspace is rejected by the same outside-the-workspace rule as a direct path.
- **Delete** asks for confirmation, then permanently removes the saved template file and its library record. Existing sandboxes created from it keep working because they already have their own environment data.
- A template file that is already missing can still be cleaned out of the library.
- Delete failures keep the dialog open with a retry. A delete that has not finished after 30 seconds is treated as a retryable failure and unlocks the dialog. Closing the delete dialog returns focus to a sensible control, including when the trigger button disappeared with the detail pane.

## Dependencies

- The template library: list, read details, save, update, delete, and warnings.
- Sandbox launch, including resume detection, workspace/mountless handling, source authorization, and progress reporting.
- The Create wizard for new templates and edit mode.
- The dashboard, which receives a launched sandbox after the dialog closes.

## Testing notes

- The accessibility suite scans the template list, detail pane, launch dialog, and delete dialog.
- Fixture tests should cover: an empty library, no search matches, unreadable-file warnings, warnings-check failure, copy success/failure, launch with a new name, resume of an existing name with locked workspace controls, launch failure with retry, and deletion success/failure.
- Backend tests cover in-place updates, managed and custom paths, refusing overwrites and symlinked template files, deletion cleanup, stale records, mountless launches, source authorization, and the resume-without-recreate path. Run `cargo test --all-targets` from `src-tauri`.
