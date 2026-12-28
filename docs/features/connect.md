# Connect

Connect takes a running sandbox and helps the user work inside it: open Sandy Desktop, start a shell in the computer's native terminal, or connect an editor to the sandbox over SSH.

The dashboard row's **Open** button and **Open sandbox** in the detail pane use the same last-selected method across sandboxes. The inspector shows its name. The chevron opens all four choices; selecting one uses it immediately. Sandy remembers that choice in local storage, defaulting to **Sandy Desktop** if no valid preference is available. Start a stopped sandbox first.

Only **Terminal** and **OpenCode Desktop** open the connection dialog. Switching between them there also updates the preference.

## Terminal

- **Open Terminal** opens the computer's terminal with an interactive Bash session in the sandbox. This uses the `sbx` CLI directly, so it does not require SSH setup.
- Sandy launches the platform's terminal application (macOS Terminal, Windows Terminal or PowerShell, or a Linux terminal emulator) and reports a failure inline if no supported terminal can be opened. The sandbox stays untouched.
- The button is unavailable (announced as disabled) while the sandbox is not running or while a terminal is being opened, and stays focusable so keyboard focus remains inside the open dialog through success and failure. Closing the dialog is blocked during that operation; if it does not finish within 30 seconds, the dialog reports a retryable error and unlocks for a retry.
- Success is announced in the dialog; the new terminal is a separate window that stays open independently of Sandy. Closing the dialog returns focus to the dashboard opener.

## Sandy Desktop

**Sandy Desktop** opens the [in-app desktop](desktop.md) directly beside the rail with Chat focused. **Disconnect** returns to the dashboard. While working in Desktop, Escape belongs to the remote application.

## SSH with an editor

**VS Code** and **OpenCode Desktop** use the sandbox's managed SSH alias rather than a network address and port.

- The SSH host is `<sandbox-name>.sbx` with user `_default_user_`. The user placeholder lets the image choose its own user rather than the host account.
- The command is `ssh <sandbox-name>.sbx`. SSH is proxied through the Docker Sandboxes daemon's local socket or named pipe, not TCP port 22.
- The alias depends on SSH client configuration produced by `sbx setup ssh`. Setup runs this automatically after sign-in; if it failed there, the user can run that command later.
- **SSH connection details** starts collapsed for Terminal and expanded for OpenCode Desktop or a read failure. **Open Terminal** stays in the footer for Terminal, and **Copy SSH command** is available when the details are open.
- Connection information is read when the dialog opens. A read failure shows an error with a retry, and the instructions fall back to the same `<name>.sbx` host. Retrying keeps focus inside the dialog while loading and after recovery.

- **OpenCode Desktop**: follow the dialog's instructions to open Settings → Server → Add SSH Server and enter the host.
- **VS Code**: install VS Code and Remote – SSH. Sandy checks the running sandbox and asks the OS to open `vscode://vscode-remote/ssh-remote+<name>.sbx/` directly. A launch error appears on the dashboard. VS Code handles subsequent prompts and SSH errors; a successful handoff does not confirm a connection.

An SSH connection may resume a stopped sandbox by itself, but the dialog still explains that the sandbox is not running and points back to **Start**; it does not silently start a sandbox the user did not ask to run.

## Feedback and closing

- Copy actions and terminal-launch outcomes appear in one live region, with errors announced assertively.
- **Done**, the close button, Escape, and a click outside the dialog close it when no operation is in flight.
- A failed terminal launch keeps the dialog open so the error can be read and the action retried.

## Dependencies

- The sandbox command service for connection information and opening the terminal.
- The dashboard, which selects the sandbox and owns the dialog.
- Setup, which configures SSH access automatically after sign-in.

## Testing notes

- The accessibility suite scans the connect dialog with a running sandbox fixture.
- Open Sandy Desktop from both dashboard entry points and verify Disconnect returns to the opener. Choose VS Code and check that only `open_vscode` is requested for the connection. Reload and verify the same primary action. On a packaged build check the VS Code remote indicator names the selected host.
- Fixture tests should cover: terminal success, terminal launch failure, connection-info loading and failure with retry, copy success and failure, and the non-running banner with an unavailable terminal button. Keep keyboard focus inside the dialog through terminal success/failure, connection-info retry, and close; `dashboard-action-focus.test.tsx` covers those focus journeys.
- Rust tests cover the managed SSH alias, the image-chosen user, no port, and the terminal launcher's argument handling. Platform terminal discovery and AppleScript/PowerShell escaping need platform-specific smoke tests.
