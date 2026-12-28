# Connect

Connect takes a running sandbox and helps the user work inside it: open Sandy Desktop, start a shell in the computer's native terminal, or connect an editor to the sandbox over SSH.

The dashboard row's **Open** button reuses the last-selected method across sandboxes. The detail pane's primary button shows that method once, with its logo: **Sandy Desktop**, **VS Code**, **Terminal**, or **OpenCode Desktop**. Both chevrons open all four choices; selecting one uses it immediately. Sandy remembers that choice in local storage, defaulting to **Sandy Desktop** if no valid preference is available. Start a stopped sandbox first.

Only **OpenCode Desktop** opens the connection dialog. **Sandy Desktop**, **VS Code** and **Terminal** launch directly from either entry point.

## Terminal

- **Terminal** opens the computer's terminal with an interactive Bash session in the sandbox. This uses the `sbx` CLI directly, so it does not require SSH setup.
- Sandy launches the platform's terminal application (macOS Terminal, Windows Terminal or PowerShell, or a Linux terminal emulator) and reports success or failure as a dashboard notification. The sandbox stays untouched on failure.
- The launching action is unavailable (announced as disabled) while the sandbox is not running or while a request is in flight, and stays focusable through success and failure. If opening does not finish within 30 seconds, Sandy reports a retryable error and unlocks the action.
- The new terminal is a separate window that stays open independently of Sandy.

## Sandy Desktop

**Sandy Desktop** opens the [in-app desktop](desktop.md) directly beside the rail with Chat focused. **Disconnect** returns to the dashboard. While working in Desktop, Escape belongs to the remote application.

## SSH with an editor

**VS Code** and **OpenCode Desktop** use the sandbox's managed SSH alias rather than a network address and port.

- The SSH host is `<sandbox-name>.sbx` with user `_default_user_`. The user placeholder lets the image choose its own user rather than the host account.
- The command is `ssh <sandbox-name>.sbx`. SSH is proxied through the Docker Sandboxes daemon's local socket or named pipe, not TCP port 22.
- The alias depends on SSH client configuration produced by `sbx setup ssh`. Setup runs this automatically after sign-in; if it failed there, the user can run that command later.
- Connection information is read when the dialog opens. A read failure shows an error with a retry, and the instructions fall back to the same `<name>.sbx` host. Retrying keeps focus inside the dialog while loading and after recovery. **Copy SSH command** copies `ssh <name>.sbx`.

- **OpenCode Desktop**: follow the dialog's instructions to open Settings → Server → Add SSH Server and enter the host.
- **VS Code**: install VS Code, its `code` launcher and Remote – SSH. Sandy checks the running sandbox, asks the guest for its working directory with `sbx exec --no-progress <name> pwd`, then starts `code --new-window --folder-uri vscode-remote://ssh-remote+<name>.sbx/<guest workspace>`. The guest directory is authoritative: a host-linked workspace may be mounted at a different or translated path, and a mountless sandbox uses its image workspace. A workspace read or launch error appears on the dashboard. VS Code handles subsequent prompts and SSH errors; a successful handoff does not confirm a connection.

An SSH connection may resume a stopped sandbox by itself, but commands still require the running sandbox reported by the dashboard, and the dialog explains that the sandbox is not running so the user can return to **Start**.

## Feedback and closing

- Copy outcomes appear in the dialog's live region, with errors announced assertively. Terminal and VS Code launch outcomes appear as dashboard notifications.
- **Done**, the close button, Escape, and a click outside the dialog close it.

## Dependencies

- The sandbox command service for connection information, guest workspace read, VS Code launch and native terminal launch.
- The dashboard, which selects the sandbox, owns the OpenCode dialog and shows launch feedback.
- Setup, which configures SSH access automatically after sign-in.

## Testing notes

- The accessibility suite scans the OpenCode dialog with a running sandbox fixture. `dashboard-action-focus.test.tsx` covers direct Terminal launch with failure and retry, its remembered primary action, connection-info retry focus, and dialog close focus.
- Open Sandy Desktop from both dashboard entry points and verify Disconnect returns to the opener. Choose VS Code and check that `open_vscode` is requested once with no dialog; reload and verify the inspector shows **VS Code** and the row's **Open** launches it again. On a packaged build check VS Code opens a new window at the guest workspace, including a host-linked sandbox whose guest path differs from the host path and a mountless sandbox.
- Fixture tests should cover terminal success and failure, connection-info loading and failure with retry, copy success and failure, and the non-running banner.
- Rust tests cover the managed SSH alias, guest workspace discovery, VS Code URI escaping, new-window arguments, terminal launcher argument handling, and a fake VS Code executable on Unix. Platform executable discovery, AppleScript/PowerShell escaping and actual VS Code Remote – SSH connections need platform smoke tests.
