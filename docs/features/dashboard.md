# Dashboard

The dashboard is the home page: every local Docker Sandbox the CLI knows about, with its state and a detail pane for acting on one sandbox. It is also where launches from other pages arrive.

## The list

- Rows show the sandbox name, agent, workspace, and a state pill. A sandbox with no host workspace is labelled "No host workspace" and is mountless.
- The header summarises how many sandboxes are running, stopped, and inactive. The rail's Sandboxes badge shows the same total.
- Search matches name, agent, and workspace. No matches offers **Clear search**; an empty list offers **Create sandbox**.
- The dashboard refreshes on mount, every five seconds, on window focus, after lifecycle actions, and on request. Overlapping reads share a request. If an action finishes during a poll, a fresh read follows it. Results from a previous mount are discarded.
- The list only refreshes when the CLI is installed. Without it the page says to install the CLI and the refresh control is disabled.
- Selection survives refreshes. The first row is selected when the list first loads; after the detail pane is deliberately closed, polling does not reopen it. A launch handed over from Create or Templates selects the new sandbox only once the CLI's list actually reports that name.

## Sandbox actions

The row's primary button is **Open** for a running sandbox and **Start** for any other. Opening a running sandbox opens the Connect dialog. The detail pane repeats the primary action and adds lifecycle controls.

| Action               | Behavior                                                                                                                                                               |
| -------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Start                | Resumes the existing sandbox with its recorded agent, kits, and workspace. Sandy does not recreate it.                                                                 |
| Stop                 | Stops the sandbox but keeps its internal files.                                                                                                                        |
| Restart              | Stops and then starts the sandbox. If stopping fails, starting is not attempted; if starting fails after a successful stop, the error says the sandbox is now stopped. |
| Open / Open Terminal | Opens the connect flow for a running sandbox.                                                                                                                          |
| Remove               | Offered only while the sandbox is not running.                                                                                                                         |

Only one action can run per sandbox at a time. While it runs, that sandbox's row and inspector controls are disabled; the spinner appears only in the button that was pressed. Success and failure are announced through a toast. Every completed action triggers a fresh list read, because the CLI is the source of truth for the resulting state.

State parsing tolerates decorated CLI values and treats anything that is not clearly `running` or `stopped` as inactive. The detail pane still shows the CLI's own label so an unfamiliar future state is visible rather than hidden.

## MCP servers

The inspector shows the selected sandbox's MCP gateway mode and the host registrations attached to it. This state comes from `sbx inspect <sandbox> --json`; Sandy never infers attachments from the host registration list. The CLI reports `static` or `dynamic` mode. If the mode or attached-server list is omitted, the section says that information is unavailable instead of claiming there are no servers. A reported empty list is shown as **No MCP servers attached.** The read also works for a stopped sandbox, but only a running sandbox offers **Add server** and **Unload**; attachments persist across stop and start.

**Add server** opens a picker of registrations that already exist on this computer. The host-wide list is read only when the picker opens, and registrations already attached to the selected sandbox are hidden. If current attachments are unavailable, every registration is listed with a note. Loading gives the running sandbox that server's tools immediately without changing the saved host registration or its credentials. **Unload** detaches the registration from this sandbox only; it does not delete or revoke the host registration, and a dynamic agent can attach it again. Both actions announce a toast and force a fresh gateway read.

The section reads when the inspector opens, when the sandbox starts or stops, after a successful add or unload, on window focus at most once every five seconds, and every ten seconds while the sandbox is running. A failed refresh keeps the last successful result with an error and **Try again**; a failed first read shows only the error. Picker failures keep the dialog open and retry in place. Selecting another sandbox remounts the section, so a pending read can never paint the previous sandbox's mode or server names.

## Removing a sandbox

Remove is a confirmed, destructive action. The dialog says it deletes the sandbox and its internal files, while a workspace folder shared from the host keeps its files and persistent kit volumes survive until they are removed separately. The CLI is invoked non-interactively with its own confirmation skipped because Sandy has already asked. A failure keeps the dialog open with a retry; closing is blocked while the removal is in flight. A removal that has not finished after 30 seconds is treated as a retryable failure and unlocks the dialog, so a hung CLI cannot trap the user. The command keeps running after that deadline, so the next list refresh may already show the sandbox gone. On success the selection is cleared and the list updates on its next poll.

## Setup banner

When the setup status is known and either the CLI is not installed or the user is not signed in, a banner says setup must be finished before creating sandboxes. Existing sandboxes remain listed, so the banner never hides the page. **Finish setup** reopens the dedicated setup window. With setup complete but clipboard image pasting off, the main window shows a one-time lower-left tip pointing at Settings; see [Setup](setup.md#clipboard-image-paste-tip).

## Errors and empty states

- A failed first load shows an error banner with **Try again** above the panel; there are no rows to show.
- A failed refresh keeps the last known rows visible and puts the error above them, so the page recovers without replaying the list.
- A failed action is reported as a toast and does not invent a new state for the sandbox; the refresh after the action determines what is shown next.
- If setup cannot be checked at all, the app lands on Settings with the error rather than presenting an unverified dashboard.

## Dependencies

- Setup status: whether the CLI is installed and signed in.
- The sandbox command service for listing, start/stop/restart, removal, terminal, and SSH connection info.
- The MCP gateway read, load, and unload commands, plus the host registration list from the MCP servers page.
- Connect for the open-sandbox dialog.
- Create and Templates, which launch sandboxes and hand the new name back to the dashboard.

## Testing notes

- The accessibility suite scans the dashboard with fixtures, with a sandbox-list error, and at the narrow phone-width layout.
- Add or extend fixture tests for: running vs stopped rows, a mountless sandbox, search with no matches, action success and failure toasts, a refresh failure that keeps stale rows, removal cancellation/failure/success, a pending launch selection, and the inspector's MCP section (attached servers, unavailable versus empty state, lazy add picker, unload, and a stopped sandbox hiding mutations while still reading state).
- Rust lifecycle tests cover refusing to start a sandbox that does not exist, restart ordering, failure messages, and rejecting unsafe names before they reach the CLI. Run `cargo test --all-targets` from `src-tauri`.
