# Dashboard

The dashboard is the home page: every local Docker Sandbox the CLI knows about, with its state and a detail pane for acting on one sandbox. It is also where launches from other pages arrive.

## The list

- Rows show the sandbox name, agent, workspace, and a state pill. Multiple host workspace paths share the row line, separated by commas and truncated with an ellipsis. A sandbox with no host workspace is labelled "No host workspace" and is mountless.
- A long sandbox name never grows the page: the row and the inspector heading truncate it with an ellipsis on one line, and hovering either shows the full name. The inspector header keeps its height, so the actions and MCP servers stay where a short name puts them.
- The inspector's **Workspace** field shows one folder per line and becomes **Workspaces** when the CLI reports more than one. A path too long for the pane is truncated with an ellipsis; hovering it shows the full path. A mountless sandbox shows **None (mountless)**, and the boundary note below switches between "This folder is shared with your host" and "These folders are shared with your host".
- The tile beside a name is derived from that name: one of 25 glyphs in one of eight tints. The list and inspector always agree, nothing is stored, and renaming a sandbox changes its tile.
- Choose **All**, **Running**, **Stopped**, or **Inactive** (when present) to filter by state. Counts cover the full local list. Search narrows that view by name, agent or any workspace path. No matches offers **Clear search** or **Clear filters**; an empty list offers **Create sandbox**.
- The dashboard refreshes on mount, every five seconds, on window focus, after lifecycle actions, and on request. Automatic polling pauses while the last read failed and resumes after a successful read, so the status strip's retry and window focus are the ways back. Overlapping reads share a request, bounded by a 20-second backend CLI read deadline (and a 35-second frontend safety net) so a wedged CLI cannot stall polling or block retries. If an action finishes during a poll, a fresh read follows it. Results from a previous mount are discarded.
- The list only refreshes when the CLI is installed. Without it (or while an app-level error blocks the list) the page says so, `aria-busy` clears, and the refresh control is unavailable.
- In wide windows the inspector stays beside the list and initially previews the first match. Selecting a different sandbox resets the inspector's scroll position to the top while same-sandbox polling keeps your place. Closing the inspector keeps it closed across polls. Changing a filter resets the preview. The sun rises for a running sandbox and sets for other states, immediately with reduced motion.
- Below 980px, down to the 600 × 480 minimum, the list gets the full width. Select a row to replace it with details. **All sandboxes** or Escape returns to the filtered list and focuses the row if still visible, including after a lifecycle action because focus stays on the replacement control inside the details pane. Row actions work without opening details and keep focus on the row action, or move to the next row or search when the row leaves the filtered list. Try stopping a sandbox while filtering by Running: its inspector stays open and the row drops out of the results when you go back.
- **View sandbox** from Create or Templates clears filters and opens the new sandbox only once the CLI reports its name.

## Stable layout

The dashboard paints its final width before the list reports anything, so a slow or failed `sbx` read never moves the page.

- The page head always shows a subtitle line. It reads the list status while loading, then a sandbox count once the CLI reports names, so the heading and **Create sandbox** stay put.
- At 980px and wider the board keeps its two-column shape while loading, empty, and after a failed first load, with a bounded placeholder in the inspector column (dune strip, name, and button shapes). The placeholder does not reserve the real inspector's height: the loaded inspector is taller and grows downward without moving the list. Below 980px the board stays single-column and the compact detail still replaces the list.
- A list with rows that the user filtered to nothing, or whose inspector the user closed, remains single-column; that layout comes from the user's own choice, not from pending data.
- The status strip below the page head occupies a fixed slot in every state, including compact detail. It is empty unless a failure is showing, so a notice appearing or clearing changes no geometry.

## Sandbox actions

The row's primary button is **Open** for a running sandbox and **Start** for any other. The detail pane's primary button shows the last [connection method](connect.md) once with its logo, initially **Terminal**. Both primary actions reuse that choice; use the chevron on either to choose a different method. The detail pane adds **Stop** and **Restart** while running, or **Remove** otherwise.

| Action | Behavior |
| ------ | -------- |
| Start | Resumes the existing sandbox with its recorded agent, kits, and workspace. Sandy does not recreate it. |
| Stop | Stops the sandbox but keeps its internal files. |
| Restart | Stops and then starts the sandbox. If stopping fails, starting is not attempted; if starting fails after a successful stop, the error says the sandbox is now stopped. |
| Open | Launches the native terminal directly, launches VS Code in a new window at the guest workspace, or shows the OpenCode Desktop instructions. |
| Remove | Offered only while the sandbox is not running. |

Only one lifecycle action can run per sandbox at a time. While it runs, that sandbox's row and inspector controls are unavailable (announced as disabled) but stay focusable so pressing an action never drops keyboard focus to the page body; the spinner appears only in the button that was pressed. Success and failure are announced through a toast that stays within the bottom-right region at every supported window size: long unbroken sandbox names, CLI paths, and URLs wrap across lines instead of widening the card offscreen, and the icon and dismiss control stay visible. Removal reports failure in its confirmation dialog and success through the same toast. The controls become available as soon as the action itself settles. Keyboard focus stays on the same control for **Restart**, **Refresh**, and retry actions, moves to the replacement primary action (**Start sandbox**) after **Stop** once the state updates, and is never left on **Remove**. Every completed action triggers a fresh list read, because the CLI is the source of truth for the resulting state; that read can land after the controls are usable again, so a row may briefly show its previous state until it arrives. A following lifecycle action started in that window is allowed and reported by its own toast. Removal hides the sandbox immediately and re-reads the list; see [Removing a sandbox](#removing-a-sandbox).

State parsing tolerates decorated CLI values and treats anything that is not clearly `running` or `stopped` as inactive. The detail pane still shows the CLI's own label so an unfamiliar future state is visible rather than hidden.

## MCP servers

The inspector reads the selected local sandbox's gateway with `sbx inspect`, including while stopped. **Refresh servers** checks again. Sandy checks on focus, after a state change, and every ten seconds while running. An unavailable list is distinct from a confirmed empty list; a failed refresh reports the error alongside the last successful read.

On a running sandbox, **Add server** searches the [registrations saved on this computer](mcp.md) and omits already attached names when known. Each picker row's accessible name combines the server name, its metadata (such as whether sign-in is needed), and the add action for the sandbox (for example `filesystem — Local app — Add to web`), so rows stay distinguishable and the action is clear out of context. A failed add stays open for retry. **Stop using** detaches a server from this sandbox only, even if the registration has been removed. Changes persist across restarts. A dynamic gateway can discover the server again. Start a stopped sandbox to change its attachments.

## Removing a sandbox

Remove is a confirmed, destructive action. The dialog says it deletes the sandbox and its internal files, while a workspace folder shared from the host keeps its files and persistent kit volumes survive until they are removed separately. The CLI is invoked non-interactively with its own confirmation skipped because Sandy has already asked. A failure keeps the dialog open with a retry; closing is blocked while the removal is in flight. A removal that has not finished after 30 seconds is treated as a retryable failure and unlocks the dialog, so a hung CLI cannot trap the user. The command keeps running after that deadline, so the next list refresh may already show the sandbox gone. On success a `Removed <name>.` toast announces the result, the row disappears immediately and stays hidden while a fresh list read confirms the CLI state. A poll or read that started before the removal cannot bring the row back or let its actions run, even when it returns data from before the deletion; a later authoritative read remains the source of truth. Selection clears and focus moves to the next or previous visible row, or to the search field when no row remains, in both compact and wide layouts.

## Setup banner

When the setup status is known and either the CLI is not installed or the user is not signed in, a banner says setup must be finished before creating sandboxes. Existing sandboxes remain listed, so the banner never hides the page. **Finish setup** reopens the dedicated setup window. With setup complete but clipboard image pasting off, the main window shows a one-time lower-left tip pointing at Settings; see [Setup](setup.md#clipboard-image-paste-tip).

## Daemon restart error

sbx 0.55 and later refuse daemon-backed commands when the running daemon was started by a different build than the installed CLI, which happens after an `sbx` upgrade. The dashboard treats this as an app error rather than a setup step: an alert says **Docker Sandboxes needs to restart.**, explains that running sandboxes will be stopped, and offers **Restart service**. The failed list and its generic refresh error are suppressed while this error is shown. Restarting calls `sbx daemon restart`, re-runs the setup check, and reloads the list. A failed restart or a daemon that still reports a mismatch keeps the alert open with the failure.

## Errors and empty states

- Failures that arrive without user input report in the fixed-height status strip below the page head, never by inserting a banner above the board. The strip is present but empty in every state, so the list does not move when the notice appears or clears.
- A failed first load says **Couldn’t load your sandboxes.** with the CLI's message and **Try again**; the page head, board, and inspector column keep their first-paint geometry and there are no rows to show.
- A failed refresh keeps the last known rows visible and says **Couldn’t refresh your sandboxes. Showing the last known list.** The raw error follows as a single truncated line whose tooltip holds the full text. Rows stay selectable and search/filter still work, and the list header keeps its own refresh control. **Try again** runs the same read and reads **Retrying…** while unavailable; focus stays on the retry control until recovery, then returns to a list control (or the compact inspector) when the strip disappears. Identical failures repeat once per outage rather than once per poll, and a successful read clears the strip in place.
- While a failed read stands, the five-second poll stops so that starting another read cannot disable **Try again**. Retrying from the strip or returning focus to the window reads again; a successful read clears the strip and resumes polling.
- A failed action is reported as a toast and does not invent a new state for the sandbox; the refresh after the action determines what is shown next.
- A blocking app state keeps the full-page banner: the daemon-restart alert and the setup banner still own the page. They are not background failures and are not reported in the strip.
- If setup cannot be checked at all, the app lands on Settings with the error rather than presenting an unverified dashboard.

## Dependencies

- Setup status: whether the CLI is installed and signed in.
- The sandbox command service for listing, start/stop/restart, removal, native terminal, VS Code workspace launch, and SSH connection info.
- Connect for method selection, single-label launch buttons, direct launch actions, and the OpenCode Desktop dialog.
- Create and Templates, which launch sandboxes and hand the new name back to the dashboard.

## Testing notes

- Run `pnpm test:properties both errors` to exercise a failed stop at different window sizes. The diagnostic must remain visible after retry and resize, with `web` still running. `inspectorScroll` checks that switching sandboxes resets the inspector scroll container, and `fuzzDashboard` explores the live controls and checks spacing, notification count, overflow, and consistency between sandbox avatars.

- Attach a saved server, verify it in the server's **Sandboxes** list, stop and restart the sandbox, then detach it. Check unavailable, empty, stale and failed reads separately.

- Compare **Dashboard**, **Stopped**, **Compact Inspector**, and **Add Server** under **Windows → Dashboard** in [Storybook](../storybook.md). Switch Dashboard to the Compact window viewport to see the list alone. Start and stop a sandbox and check both state labels with normal and reduced motion.

- The accessibility suite scans the dashboard with fixtures, with a first-load error, with stale rows in the status strip, and at the narrow phone-width layout. `src/test/sandbox-mcp.test.tsx` opens the add-server picker, asserts each row's accessible name includes the server name, metadata, and add action, and scans the open picker with axe.
- Add or extend fixture tests for: running vs stopped rows, a mountless sandbox, one and multiple workspace paths in the inspector, a long name that stays on one line in the row and the inspector heading, search with no matches, action success and failure toasts, a refresh failure that keeps stale rows, removal cancellation/failure/success, the daemon-restart error and its successful restart, and a pending launch selection.
- `src/test/toast-layout.test.tsx` checks action toasts at 600×480 with a 128-character unbroken sandbox name and a long unbroken CLI error token: the card stays within the 380px toast region and the viewport, the text wraps without horizontal overflow, the dismiss control stays inside the card, and clicking it removes the toast. It also checks a normal short toast stays compact on one line.
- `src/test/dashboard-geometry.test.tsx` guards the first-paint geometry at 1280×800, 1000×700, and 600×480: the page head height, board top and width, grid columns, list width, and status slot stay within a pixel while the list resolves or fails. It also forces a failed refresh with no user input and checks that the rows, slot, and recovery do not move.
- Browser-mode tests cover the reads that can wedge the dashboard: `dashboard-action-lock.test.tsx` holds the post-action read open and asserts the row re-enables with no spinner, `dashboard-remove.test.tsx` asserts removal success toast, immediate row removal and refresh, stale poll suppression, and focus restoration in compact and wide layouts, `dashboard-list-recovery.test.tsx` asserts a rejected read pauses the poll and that the status-strip retry or a failed first load recovers, `dashboard-second-click.test.tsx` asserts a second action during the post-action read raises nothing, and `dashboard-action-focus.test.tsx` covers keyboard focus through Stop/Escape compact details, Restart, list-row actions, Refresh and retry recovery.
- Rust lifecycle tests cover refusing to start a sandbox that does not exist, restart ordering, failure messages, and rejecting unsafe names before they reach the CLI. Run `cargo test --all-targets` from `src-tauri`.
