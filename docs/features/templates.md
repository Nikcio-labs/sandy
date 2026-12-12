# Templates

Templates are reusable environment definitions saved on the computer. A template records the agent or workload, its mixins and pinned inputs, the workspace choice, and the generated environment file. Launching a template creates a new sandbox — or resumes an existing one — from that starting point.

## Browsing

- The Templates page lists every readable saved template with its name, agent, kit format version, and workspace (or `mountless`).
- The count badge matches the number of readable templates. The refresh button reloads both the list and file warnings.
- Search matches name, agent, workspace, and template file path.
- An empty library explains what a template is and offers **Create template**. No search matches offers **Clear search**.
- Selecting a row opens a detail pane with the agent and kit badges, workspace, template file path, the saved YAML, a copy action, and **Launch**, **Edit**, and **Delete**.
- Copying YAML reports success; if clipboard access fails, the message tells the user to select the preview and copy it manually.

Sandy owns the location of the templates it stores itself: the file is always read from `<app data>/templates/<id>/sbxenv.yaml`, derived from the record id, and the path stored in the library is never used to reach it. A library record whose id contains anything other than lowercase letters, numbers, and hyphens is refused before any file operation. Templates saved at a custom location carry an explicit location marker and are read from the recorded path.

The page loads readable templates and warnings independently. A broken template file becomes a warning and never hides the other templates. If the list itself cannot be read, an error banner offers a retry. A failed warnings check is also shown separately, with its own retry.

## Launching

The launch dialog starts with the template's name and workspace. The user can choose a different name and, for a workspace template, a different folder. **Run without a workspace (mountless)** is available for a workspace template and starts an isolated sandbox with no host folder.

If the entered name already exists, the dialog says it will **Resume** that sandbox and locks the workspace choices. Resuming keeps the existing sandbox's agent, kits, and workspace; the template is not applied again and no environment is recreated.

For a new name, launch runs in the background, reports its phases (preparing, checking trusted kit sources, creating, starting, ready), and streams the CLI console output for environment creation and startup. A resume streams the `sbx run --detach` startup output too. The dialog stays open while a launch is running; closing and cancelling are disabled while it is progressing. If the CLI stops reporting progress for fifteen minutes (a launch can legitimately spend ten minutes downloading images or tools), the dialog treats the launch as stuck, shows a retryable error, and unlocks its controls; the command keeps running in the background, so check the sandbox list before launching the same name again.

- The console stays visible for the whole dialog session: while creating, while starting, after a resume, and after a failure. A retry keeps the failed attempt's lines above the new attempt, so diagnostics are never lost.
- Success does not close the dialog. It reports that the sandbox is ready and keeps the console on screen until the user chooses **View sandbox** (which selects it on the dashboard) or closes the dialog.
- Each new launch uses a separate YAML snapshot. Name and workspace overrides preserve other settings, including extra keys on a workspace object. The saved template stays intact.
- On a failure while creating or starting, the error stays in the dialog with a retry. The environment file used for that launch is retained on disk and named in the error so the user can diagnose or retry without losing the template.
- A sandbox that was created but failed to start is not recreated on the next attempt; launching the same name resumes it.
- Launching a mountless template stays mountless. Gaining a workspace requires editing the template, so an accidental launch cannot mount a host folder that the saved environment was designed to avoid.
- Sources for Git-hosted kits must be trusted. Launch checks the sandbox's `kit.allowedSources` list rather than a provider's enabled switch, so disabling a provider for discovery does not break existing templates. A missing repository is reported with a pointer to Settings → Kit providers; managed or administrator-locked policy is reported rather than overridden.
- Launching from the Create wizard (**Save & launch** or **Update & launch**) shows the same console on its finished panel, before the saved YAML. The panel stays until **View sandbox** or another explicit action. The YAML preview is collapsed under **Show saved YAML** to keep the launch result and console prominent.

## Editing and deleting

- **Edit** opens the Create wizard in edit mode. Saving rewrites the template's existing file in place and keeps its location; the list reloads when the wizard reports a save.
- A template stored at a custom location is confirmed again before it is changed: **Update template** and **Delete** open a file picker at the recorded path, and the operation proceeds only when the chosen file is that path. Cancelling or choosing another file leaves the template and its file untouched. The OS picker is the user gesture; the path stored in the library is not enough on its own.
- Editing refuses a template file that has been replaced by a symlink: Sandy never follows the link, so both the link and the file it points at are left untouched. The list reports the same file as a warning instead of displaying its contents. The error asks the user to save a new template instead. A symlinked template directory that resolves inside the selected workspace is rejected by the same outside-the-workspace rule as a direct path.
- **Delete** asks for confirmation, then permanently removes the saved template file and its library record. Existing sandboxes created from it keep working because they already have their own environment data.
- A library-owned template file that is already missing can still be cleaned out of the library.
- Delete failures keep the dialog open with a retry. A delete that has not finished after 30 seconds is treated as a retryable failure and unlocks the dialog. Closing the delete dialog returns focus to a sensible control, including when the trigger button disappeared with the detail pane.
- Libraries written before custom locations were marked can contain a record whose file lives outside app data. Sandy does not open that recorded path automatically: the template appears in the file warnings with its path, its file is left in place, and saving a new template is required to manage it again.

## Dependencies

- The template library: list, read details, save, update, delete, and warnings.
- Sandbox launch, including resume detection, workspace/mountless handling, source trust checks, and progress reporting.
- The Create wizard for new templates and edit mode.
- The dashboard, which receives a launched sandbox after the dialog closes.

## Testing notes

- The accessibility suite scans the template list, detail pane, launch dialog, and delete dialog.
- Fixture tests should cover: an empty library, no search matches, unreadable-file warnings, warnings-check failure, copy success/failure, launch with a new name, resume of an existing name with locked workspace controls, launch failure with retained console output and a retry, success that waits for **View sandbox**, and deletion success/failure, including a custom location that asks for the file first.
- The launch console is visible while creating or starting and remains after success or failure. The create/update finished panel places it above the collapsed saved YAML.
- Backend tests cover in-place updates, managed and custom paths, refusing overwrites and symlinked template files, library-owned records with a tampered path, the traversal-resistant record id, custom-location confirmation for update and delete, deletion cleanup, stale records, mountless launches, source trust checks, and the resume-without-recreate path. Run `cargo test --all-targets` from `src-tauri`.
- Browser tests cover a custom-location delete that asks for the file and passes the confirmed path, and a cancelled confirmation that leaves the template in place.
