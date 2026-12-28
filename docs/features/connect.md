# Connect

Connect takes a running sandbox and helps the user work inside it: open Sandy Desktop, start a shell in the computer's native terminal, or connect an editor to the sandbox over SSH.

It is opened from the dashboard — the row's **Open** button or **Open sandbox** in the detail pane — and its header names the sandbox. The dialog is only offered for running sandboxes; a stopped sandbox must be started from the dashboard first.

## Terminal

- The default method opens the computer's terminal with an interactive Bash session in the sandbox. This uses the `sbx` CLI directly, so it does not require SSH setup.
- Sandy launches the platform's terminal application (macOS Terminal, Windows Terminal or PowerShell, or a Linux terminal emulator) and reports a failure inline if no supported terminal can be opened. The sandbox stays untouched.
- The button is unavailable (announced as disabled) while the sandbox is not running or while a terminal is being opened, and stays focusable so keyboard focus remains inside the open dialog through success and failure. Closing the dialog is blocked during that operation; if it does not finish within 30 seconds, the dialog reports a retryable error and unlocks for a retry.
- Success is announced in the dialog; the new terminal is a separate window that stays open independently of Sandy. Closing the dialog returns focus to the dashboard opener.

## Sandy Desktop

Choose **Sandy Desktop** → **Open Desktop** to expand the dialog into an [in-app desktop](desktop.md) with an SSH explorer, terminal, agent chat and port publishing. SSH connection details start collapsed unless there was an error. Opening requires a running sandbox. **Disconnect** returns to the dashboard. While working in Desktop, Escape belongs to the remote application.

## SSH with an editor

The dialog also offers guided setup for **OpenCode Desktop** and **VS Code**. Both use the sandbox's managed SSH alias rather than a network address and port.

- The SSH host is `<sandbox-name>.sbx` with user `_default_user_`. The user placeholder lets the image choose its own user rather than the host account.
- The command is `ssh <sandbox-name>.sbx`. SSH is proxied through the Docker Sandboxes daemon's local socket or named pipe, not TCP port 22.
- The alias depends on SSH client configuration produced by `sbx setup ssh`. Setup runs this automatically after sign-in; if it failed there, the user can run that command later.
- **SSH connection details** starts collapsed for Terminal and expanded for editors or a read failure. Switch methods to see only the relevant steps. Verify **Open Terminal** stays in the footer for Terminal, and **Copy SSH command** is available when the details are open.
- Connection information is read when the dialog opens. A read failure shows an error with a retry, and the instructions fall back to the same `<name>.sbx` host. Retrying keeps focus inside the dialog while loading and after recovery.

Editor instructions are intentionally static and short:

- **OpenCode Desktop**: open Settings → Server → Add SSH Server and enter the host.
- **VS Code**: install Remote – SSH, use the remote connection button, choose **Connect to Host…**, and enter the host. The workspace folder is then chosen from inside the sandbox.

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
- Open Sandy Desktop from both dashboard entry points. Verify that opening another method before connecting does not start an SSH session, and that Disconnect returns to the opener.
- Fixture tests should cover: terminal success, terminal launch failure, connection-info loading and failure with retry, copy success and failure, and the non-running banner with an unavailable terminal button. Keep keyboard focus inside the dialog through terminal success/failure, connection-info retry, and close; `dashboard-action-focus.test.tsx` covers those focus journeys.
- Rust tests cover the managed SSH alias, the image-chosen user, no port, and the terminal launcher's argument handling. Platform terminal discovery and AppleScript/PowerShell escaping need platform-specific smoke tests.
