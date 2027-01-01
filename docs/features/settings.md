# Settings

Settings is the app's configuration and diagnostics area. It holds the update card and four panes: Kit providers, Secrets, Sandbox settings, and Advanced. First-run setup is handled by its own window, not here.

The pane list is a home screen; opening a pane replaces the list with a frameless detail view whose pinned page-style header places back navigation above the title, keeping the window title bar clear. Navigating away from Settings closes the open pane so its layout cannot remain behind another page. The rail's update shortcut also returns to the home screen, so the Updates card is visible. Each pane loads its own data and shows its own error and retry; a failure in one does not disable the others.

Settings uses the same page width and gutter as the rest of the app: the home card fills the page like the Templates list, and each pane's header and body line up with the other full-window panes instead of sitting in a narrower centered column. Pane bodies cap their readable width like the template and MCP panes, so forms stay compact while their left edge matches the header.

The Settings home also surfaces setup-check problems:

- A failed setup check shows **We couldn't check your setup** with **Try again**.
- Checks that were temporarily unavailable are listed under **Some setup checks are temporarily unavailable** with **Check again**.

Both trigger a fresh setup check; nothing polls setup state in the background.

Use **Back to Settings** to return focus to the section you opened. At the smallest window size, check that the section header, search controls and **Save providers** stay reachable while scrolling their panes. At a wide window, the Settings heading, the home card, and each pane's title and body share one left edge with the Templates page and its panes.

## Kit providers

Kit providers define where Create finds agents, workloads, and mixins. This pane edits provider configuration; Create chooses which saved providers a template uses. Both GitHub repositories and local folders are supported.

- Each GitHub provider (**Add GitHub repo**) has a repository (`owner/repository` or a GitHub URL), a single **Version** combobox, and an enabled switch. Each local folder provider (**Add local folder**) has a **Kit folder** path (**Browse…** or typed, pointing to a single kit/mixin folder or a parent folder containing multiple kits) and an enabled switch. Display names default automatically from the repository or folder name and can be customized inline via the card header's rename button. Repository and folder fields validate as you type: an invalid value is marked inline and saving rejects it. Attempting to save with invalid entries marks every invalid field and shows the error in the sticky save action bar, without writing anything. All entries, enabled or not, must have a valid repository or absolute folder path before saving.
- Local folder providers are always scanned fresh from disk during discovery (up to 512 candidate descriptors, skipping `.git`, `node_modules`, `target`, and symlinks), have no remote release tags, and do not require `kit.allowedSources` trust.
- When no configuration exists, a default GitHub provider is used. Old Docker Hub entries are no longer supported and are dropped when an old configuration is read.
- For GitHub providers, the version list reuses a disk cache for the same provider configuration. Opening the **Version** combobox loads tags on demand when not yet loaded, and the adjacent **Refresh versions** button bypasses the disk cache; the GitHub client can reuse successful HTTP responses for five minutes, retaining at most 64 MiB in memory. Reaching that budget drops the oldest responses so a large provider repository cannot pin unbounded memory; dropped responses are fetched again if needed. A valid enabled GitHub provider with no reference loads tags automatically. Switching repositories while a request is pending must not apply the old repository's tags to the new one.
- An empty **Version** on a GitHub provider resolves to the first tag GitHub returns, falling back to the default branch if that tag has no commit or there are no tags. The **Version** combobox also accepts any typed tag, branch, or commit directly, even if loading tags failed.
- The **Version** popup is placed against the field rather than inside the pane: it opens below when there is room and flips above when the field sits near the bottom edge, shrinking to the space available (never below roughly three rows) so it always stays inside the window. The same placement keeps the popup out of the pane's scroll area, where it used to be cut off at the smallest window size. Arrow-key navigation scrolls the highlighted version into view, and a pointer press on the popup's own background or scrollbar does not dismiss it.
- An enabled provider with an incomplete repository or folder path is called out before saving; saving and discovery reject any invalid entry.
- The enabled switch controls discovery only. Launching a Git-hosted kit requires its repository in the sandbox's trusted providers (`kit.allowedSources`). When an enabled GitHub provider's repository is missing from that list, the editor shows **Add to trusted providers** and adds both repository spellings. Existing trusted entries are preserved, and disabling a provider never removes one. Managed or administrator-locked policy is reported rather than overridden.
- Saving writes the configuration to disk. Discovery never writes provider settings. Create lists the saved providers, starts each toggle from its saved enabled state, and discovers from the selected ones. Reopen Create after changing providers here to use the new configuration.

## Secrets

Secrets are credentials stored by the `sbx` CLI. Sandy shows every secret the installed CLI reports and never maintains a service list of its own.

- Secrets are grouped by the scope the CLI reports: **Global (all sandboxes)**, a sandbox name, or **Host only (this machine)** for registry credentials. Each row shows the CLI's masked preview and type; stored values are write-only and can only be replaced.
- Add secret dialog placement: **Scope** and **Secret name** are the same combobox. Their popups open inside the dialog (not behind it), stay within its bounds, and a pointer press on the popup's background or scrollbar keeps it open.
- An empty listbox exposes its hint as a disabled, unselected option. Arrow keys cannot highlight the hint or change the typed value. When a matching scope returns, Enter can pick the first match again. Verify this in Storybook under **Components → Selection → No Suggestions** and **Windows → Settings → Add Secret**.
- **Set value** asks for a new value and replaces the stored one. The input starts empty and the dialog stays open on failure so the value can be retried without retyping. **Remove** confirms, then removes the secret from its scope. The CLI keeps no history.
- Registry pull credentials (`type: registry`) are shown read-only. `host-only` is a registry scope, never a sandbox name, and the service-secret form of `sbx secret set|rm` cannot address a registry credential: Remove would exit successfully without removing it and Set would create a separate service secret. The pane states where each registry credential applies and points to `sbx secret set --registry <host> --password-stdin` (add `-f` to replace an existing credential) and `sbx secret rm --registry <host> -f` in a terminal. That removal covers the host-only and global entries for the host; `--all-sandboxes` targets only the global entry, and `--sandbox <name>` a sandbox-scoped credential. A registry credential and a service secret with the same name remain distinct rows.
- **Set value** and **Remove** are offered only for service secrets (`type: service`) with a global or sandbox scope. The backend rejects registry types and the `host-only` scope even if a command reaches it, so neither operation can report success for the wrong credential.
- **Add secret** creates a service secret and can target global or any sandbox name, including a sandbox that does not exist yet; the secret applies once it is created. Known names and scopes are suggestions drawn from manageable service secrets, not a closed list, and `host-only` is never offered as a sandbox scope.
- Sandbox scopes must start with a letter or digit and use only letters, digits, dots, underscores, and hyphens. Secret names start with a letter or digit as well but may also contain colons: the CLI reports MCP gateway credentials as `mcp:<server>:header-<header>:endpoint` or `mcp:<server>:client_secret`, and those rows can be rotated or removed here. **Add secret** accepts the same shape, so a removed gateway secret can be restored by its reported name. The dialog validates scope, name and value as you type and disables **Add secret** until all three are valid. Secret values cannot contain line breaks because they are sent to the CLI as one stdin line. Values never appear in command-line arguments.
- A listed name that still falls outside the secret-name rule (for example one containing `/`) is never hidden: the row stays visible with **Set value** and **Remove** disabled and a note that it can only be managed with `sbx secret rm` in a terminal. This prevents offering an action that the backend would reject.
- Secrets the CLI marks as shadowed are labelled: another stored credential takes precedence for that service at runtime.
- When the CLI reports environment variables that look like credentials, the pane explains how many there are and suggests `sbx secret import`.
- Custom secrets are displayed as reported by the CLI (targets, placeholder, sandbox environment variable, scope) but are not editable here; the CLI owns that schema.
- A report whose top level is not a JSON object is a failure, not an empty list: Sandy never presents "no secrets" for a payload it could not recognize. Missing or wrongly typed fields inside a valid report still degrade to empty lists.
- A failed refresh offers **Try again** in the pane. A failed secret change keeps the dialog open with the error and allows retry. A change that does not finish within 30 seconds also unlocks the dialog.
- After **Add secret**, **Set value**, or **Remove**, the pane reads the whole list again. That re-read does not join a refresh that was already running when the change landed, and a response superseded by a newer read is ignored, so a row cannot keep (or regain) its pre-change preview. If the change itself succeeds but that re-read fails, the pane keeps the previous list and says the change was saved with **Refresh** to try reading again; it does not report the change as failed.

## Sandbox settings

This pane is a generic editor over every setting the installed `sbx` CLI reports. Keys, types, descriptions, defaults, sources, environment-variable names, and restart requirements all come from the CLI, so new CLI keys appear without an app update.

- Boolean settings toggle immediately. Other types show **Apply** once the draft differs from the current value. If the CLI reports a default source without a separate value, the editor uses the reported default.
- **Reset** appears only for overrides. It removes the override and lets the setting evaluate from its environment variable or default again.
- The editor respects the reported type: strings and numbers use a text/number input, enumerated options use a select, and JSON uses a full-width monospaced textarea that must contain a JSON object or array. The JSON editor grows with its content up to a capped height and then scrolls, so a multi-line value stays readable instead of clipping inside the narrow action column.
- Integer settings require whole numbers within the safe integer range; float settings require finite numbers. The editor checks numbers and JSON as you type and shows invalid values with a red border and an inline explanation. **Apply** uses the same checks, so invalid drafts never reach the CLI.
- A setting the CLI could not read (for example an administrator-managed key) shows the CLI's error instead of a control. Its value is unknown, not false or empty.
- A record the CLI returns without a usable key is skipped, with the skip written to the diagnostic log, so the remaining settings still load. If the CLI returns settings but none of them can be read — a sign its JSON schema changed — the pane reports an error instead of showing an empty list.
- Badges show the type, source, environment variable, and whether a daemon restart is required. Environment variables take precedence over user overrides.
- Search filters by key and description. A change applies one setting at a time, reads the whole list again on success, and leaves the draft in place on failure so it can be corrected. A rejected apply shows its error inline on the affected row, so the failure stays visible when the action was taken far down the list. The re-read does not join a refresh that started before the change, and a response superseded by a newer read is ignored, so a late pre-change snapshot cannot flip the control back. If the change is saved but the re-read fails, the pane keeps the previous list, says on that row that the saved list could not be read, and offers **Refresh**; it does not report the change as failed.

## Advanced

Advanced shows Sandy's diagnostic log: every CLI call, discovery HTTP request, command outcome, and app error, with timestamps.

- Entries are JSON Lines on disk and are shown newest first. An entry's detail, when present, expands into a scrollable, keyboard-focusable preview so long diagnostic output can be read and scrolled from the keyboard. **All entries** or **Errors only** filters the view.
- At most 300 entries are rendered initially; **Show older entries** reveals the rest. The log file is capped at 10 MB and keeps the newest records.
- **Refresh** reloads the file and **Copy log** copies the raw log. Under **More actions**, **Copy log folder** copies the directory path, **Open log folder** opens it in the file manager, and **Clear log** truncates it in place through the shared log handle so subsequent entries stay immediately visible without waiting for rotation. A missing log file is treated as an empty log, not a failure, and an externally deleted file is recreated on the next write.
- Sensitive material stays out of the log: user-typed `settings set` values are redacted wherever they appear (including in CLI errors), `sbx secret` success output is withheld, and stored secret values never reach argv in the first place. CLI failures still report useful text without echoing secret values.
- A nonzero exit with nothing on stderr does not turn stdout into the error body for these commands: `sbx secret` and `sbx settings` report `(output withheld)` instead, so a payload printed before a trailing failure cannot reach the error banner or the log. Other commands keep the stdout fallback, where it is the CLI's only explanation.
- The viewer skips malformed lines. Read, clipboard and file-manager errors stay local to Advanced.

## Dependencies

- Setup status and the setup check retry.
- Kit discovery, provider persistence, and source trust shared with Create.
- Secret and sandbox-setting commands from the CLI.
- The updater for the update card; see [Updates](updates.md).
- The diagnostic logging backend for Advanced.

## Testing notes

- In **Windows → Settings → Credentials → Saving Secret**, a pending write locks both dropdowns. Run `pnpm test:properties both disabled` to try pointer and keyboard edits. The `focus` check attempts to move focus behind Add secret, and `fuzzSettings` explores the dialog and surrounding windows.

- The accessibility suite scans the Settings root, kit-provider pane, secrets pane, sandbox-settings pane, and Advanced pane with fixtures.
- Fixture tests should cover: provider validation and save failure (including invalid fields marked on save and the error rendered in the sticky save action), cached vs refreshed versions, manual reference entry, secrets grouping and write-only dialogs, a `:`-named MCP row forwarded unchanged to set and remove, registry credentials rendered read-only with host-only labelling, an unsupported listed name shown read-only, a managed setting with an error, boolean apply and reset, valid numeric and JSON applies, rejected applies shown inline on their row with the draft kept for retry, and invalid numeric and JSON drafts that never call `set_setting`. Also cover log filtering and the render limit, and copy/open/clear failures.
- Browser tests cover the combobox placement at the 600×480 minimum window: the **Version** popup is fixed and inside the window, all options can be reached and clicked, a field near the bottom flips the popup above and escapes a short scroll container, the Add-secret popups portal into the dialog and survive a pointer press on the list, and keyboard navigation keeps the active option inside the menu.
- Post-write re-read tests use skewed read latencies: a slow pre-write refresh, a fast post-write read, and a late stale response that must not change the rendered value. Cover settings toggles, secrets set and remove, manual **Refresh** still joining one in-flight read, and a post-write read failure that keeps the prior list and reports the save honestly.
- Rust tests cover tolerant CLI parsing (including skipping settings records without a key and failing when no record maps), setting value redaction, secret output withholding, secret scope/name validation (including the real `mcp:*` names reported by `sbx secret ls --json`), registry/host-only rejection before a CLI run, trust-list merging, managed-policy rejection, and diagnostic log clearing, atomic boundary rotation, and external deletion recovery. Run `cargo test --all-targets` from `src-tauri`.
