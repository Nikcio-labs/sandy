# Dashboard

The dashboard lists every local Docker Sandbox reported by `sbx`, shows its live state, and provides a detail inspector for actions and MCP server attachments.

```mermaid
%% title: Sandbox lifecycle
flowchart LR
  stopped["Stopped"] -->|Start| running["Running"]
  running -->|Stop| stopped
  running -->|Restart| running
  stopped -->|Remove| removed["Removed"]
```

## List and layout

- Rows show a name-derived avatar tile (25 glyphs × 8 tints, shared with the inspector), name, agent, workspaces (truncated, `No host workspace` if mountless), state pill, and primary action. Long names truncate on one line with full text on hover.
- The inspector lists workspaces one per line (**Workspace** / **Workspaces**, or **None (mountless)**) and updates the host-sharing note accordingly.
- Filter by **All**, **Running**, **Stopped**, or **Inactive** (when reported); search matches name, agent, and workspace paths. No matches offers **Clear search** / **Clear filters**; an empty list offers **Create sandbox**.
- Polls on mount, every 5s, on window focus, after actions, and on manual refresh (20s backend / 35s frontend deadline). Polling pauses after a failed read and resumes once a retry or focus read succeeds.
- **Wide layout (`>= 980px`).** Keeps a stable two-column grid from first paint with a bounded inspector placeholder during load/empty/error states and a fixed-height status strip below the page head so late notices never shift geometry. Selecting a different sandbox resets inspector scroll to the top while same-sandbox polls preserve scroll. Clicking an already selected row toggles the inspector closed.
- **Compact layout (`< 980px`, down to `600×480`).** List fills the width; selecting a row opens full-width details with **All sandboxes** / `Escape` returning focus to the row.

## Actions and focus

The row's **Open** button and the inspector's primary button share the last-selected [connection method](connect.md) (default **Terminal**) inside the shared `SplitButton`.

| Action | Behavior |
| --- | --- |
| **Start** | Resumes the existing sandbox without recreating it. |
| **Stop** | Stops the sandbox and keeps internal files. |
| **Restart** | Stops then starts; if starting fails after stopping, reports that the sandbox is now stopped. |
| **Open** | Launches Terminal or VS Code directly, or opens OpenCode Desktop SSH instructions. |
| **Remove** | Available only when not running; confirms deletion of internal files while keeping host folders and persistent kit volumes. |

- One lifecycle action runs per sandbox at a time. Controls stay focusable (`aria-disabled`) while the initiating button shows the only spinner.
- Controls unlock as soon as the action settles, then a follow-up read confirms CLI state.
- Focus stays on **Restart** / **Refresh** / retry controls, moves to **Start sandbox** after **Stop** (never **Remove**), and moves to the next/previous row (or search) after removal.
- Toasts wrap long unbroken sandbox names and CLI errors inside the bottom-right region without horizontal overflow.
- **Remove** hides the row immediately, suppresses stale polls started before removal, times out after 30s to unlock retry, and keeps failure errors inside the dialog.

## MCP servers, setup banner, and errors

- The inspector reads `sbx inspect` for attached servers (including stopped sandboxes) on selection, focus, state changes, and every 10s while running. On running sandboxes, **Add server** lists unattached saved registrations with combined accessible names (`name — metadata — Add to <sandbox>`), and **Stop using** detaches from this sandbox only.
- **Setup banner** appears when `sbx` is missing or signed out without hiding existing sandboxes.
- **Daemon restart alert** (`sbx` version mismatch) suppresses the generic list error and offers **Restart service** (`sbx daemon restart`).
- **Status strip** surfaces background load/refresh failures without shifting geometry, keeping stale rows visible on refresh failure with a truncated error tooltip and **Try again**.
- A failed setup check routes to Settings instead of showing an unverified dashboard.

## Dependencies

- Setup status and `sbx` command services (list, lifecycle, remove, terminal, VS Code, SSH info).
- [Connect](connect.md) (`SplitButton`, remembered method, OpenCode dialog), [Create](create.md), and [Templates](templates.md) (launch handoff).

## Testing notes

- Run `pnpm test:properties both fuzzDashboard`, `search`, `lifecycle`, `inspectorScroll`, and `errors`.
- Verify `dashboard-geometry.test.tsx`, `dashboard-action-focus.test.tsx`, `dashboard-action-lock.test.tsx`, `dashboard-remove.test.tsx`, `dashboard-list-recovery.test.tsx`, `dashboard-second-click.test.tsx`, `toast-layout.test.tsx`, and `sandbox-mcp.test.tsx`.
- Cover running/stopped/inactive/mountless rows, multi-workspace wrapping, long-name truncation, row chevron width (`<= 40px`), refresh recovery, daemon restart, and pending launch selection.
- Run `cargo test --all-targets` in `src-tauri` for lifecycle ordering, unsafe-name rejection, and error messages.
