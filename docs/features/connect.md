# Connect

Connect opens a running sandbox using the last-selected method stored in local storage (default **Terminal**). Both the dashboard row's **Open** button and the inspector's primary button compose the shared `SplitButton`, so hover lift and press motion move both halves as one unit and both chevrons expose all three methods.

```mermaid
%% title: Connection method routing
flowchart LR
  split["Open SplitButton"] -->|Terminal| term["Native Terminal"]
  split -->|VS Code| vscode["VS Code Remote-SSH"]
  split -->|OpenCode Desktop| dialog["SSH Instructions Dialog"]
```

## Methods

| Method | Action | Requirements |
| --- | --- | --- |
| **Terminal** | Launches the host terminal with an interactive Bash session via `sbx`. | Running sandbox (no SSH setup needed). |
| **VS Code** | Confirms running state, queries guest workspace via `sbx exec --no-progress <name> pwd`, and launches VS Code directly (`--new-window --folder-uri vscode-remote://ssh-remote+<name>.sbx<encoded-path>`). | Running sandbox and `sbx setup ssh`. |
| **OpenCode Desktop** | Opens the instructions dialog (**Settings → Server → Add SSH Server**) with host `<name>.sbx` (`_default_user_`) and expanded **SSH connection details**. | `sbx setup ssh` (proxied through the daemon socket/named pipe). |

## Rules and error handling

- **Direct launches.** **Terminal** and **VS Code** never open a dialog; outcomes appear as dashboard toasts and the sandbox stays untouched on failure. Actions stay focusable (`aria-disabled`) while running or stopped, and time out after 30s with a retryable error.
- **OpenCode Desktop dialog.** Reads connection info on open. A failure shows an error with retry and falls back to `<name>.sbx`, keeping **SSH connection details** expanded and moving focus to its stable summary while loading and after recovery. Copy feedback uses one live region (errors assertive).
- **Non-running guard.** Because SSH can auto-resume a stopped sandbox, **VS Code** checks running state first and the dialog warns if the sandbox stops while open.
- **Closing.** **Done**, close button, `Escape`, or backdrop click closes the dialog.

## Dependencies

- Sandbox command service (connection info, guest workspace lookup, native terminal, VS Code launch).
- [Dashboard](dashboard.md) (selection, remembered method, dialog hosting) and [Setup](setup.md) (`sbx setup ssh`).

## Testing notes

- Run `pnpm test:properties both fuzzConnect` and `connection` (direct launches, dialog close paths, SSH details toggle, remembered method).
- `dashboard-action-focus.test.tsx` covers Terminal/VS Code retry focus, menu keyboard navigation and `Escape` focus restore, persistence, and OpenCode Desktop connection-info retry focus.
- Run `cargo test --all-targets` in `src-tauri` for SSH alias formatting, stopped-sandbox rejection, VS Code URI escaping, and launcher arguments. Manually smoke-test host-linked and mountless workspaces on each OS.
