# Connect

Connect takes a running sandbox and helps the user work inside it: start a shell in the computer's native terminal, launch VS Code directly over Remote – SSH, or view OpenCode Desktop SSH instructions.

The dashboard row's **Open** button reuses the last-selected method across sandboxes. The detail pane's primary button shows that method once, with its logo: **Terminal**, **VS Code**, or **OpenCode Desktop**. Both controls use the shared `SplitButton` so hover lift and press motion move both halves as one unit; both chevrons open all three choices and selecting one uses it immediately. Sandy remembers that choice in local storage, defaulting to **Terminal** if no valid preference is available. Start a stopped sandbox first.

Only **OpenCode Desktop** opens the connection dialog. **Terminal** and **VS Code** launch directly from either entry point.

## Terminal

- **Terminal** opens the computer's terminal with an interactive Bash session in the sandbox. This uses the `sbx` CLI directly, so it does not require SSH setup.
- Sandy launches the platform's terminal application (macOS Terminal, Windows Terminal or PowerShell, or a Linux terminal emulator) and reports success or failure as a dashboard notification. The sandbox stays untouched on failure.
- The launching action is unavailable (announced as disabled) while the sandbox is not running or while a request is in flight, and stays focusable through success and failure. If opening does not finish within 30 seconds, Sandy reports a retryable error and unlocks the action.
- The new terminal is a separate window that stays open independently of Sandy.

## SSH with an editor

**VS Code** and **OpenCode Desktop** use the sandbox's managed SSH alias rather than a network address and port.

- The SSH host is `<sandbox-name>.sbx` with user `_default_user_`. The user placeholder lets the image choose its own user rather than the host account.
- The command is `ssh <sandbox-name>.sbx`. SSH is proxied through the Docker Sandboxes daemon's local socket or named pipe, not TCP port 22.
- The alias depends on SSH client configuration produced by `sbx setup ssh`. Setup runs this automatically after sign-in; if it failed there, the user can run that command later.
- **VS Code** checks that the sandbox is running, reads the guest's workspace path via `sbx exec --no-progress <name> pwd`, and launches the VS Code executable directly (avoiding `code.cmd` on Windows so percent-encoded characters are not shell-expanded) with `--new-window --folder-uri vscode-remote://ssh-remote+<name>.sbx<encoded-path>`. The sandbox stays untouched on failure.
- **OpenCode Desktop** opens the connection dialog with setup steps (**Settings → Server → Add SSH Server** and the `<name>.sbx` host) and expanded **SSH connection details**.
- Connection information is read when the OpenCode Desktop dialog opens. A read failure shows an error with a retry and keeps **SSH connection details** expanded; retrying keeps the disclosure open and moves focus to the stable **SSH connection details** summary while loading and after recovery.

An SSH connection may resume a stopped sandbox by itself, so **VS Code** confirms the sandbox is running before querying the workspace, and the OpenCode Desktop dialog still shows a non-running banner pointing back to **Start** if the state changes while it is open.

## Feedback and closing

- Terminal and VS Code launch outcomes appear as dashboard toasts, with errors reporting the failure message so the user can retry.
- In the OpenCode Desktop dialog, copy actions appear in one live region, with errors announced assertively.
- **Done**, the close button, Escape, and a click outside the OpenCode Desktop dialog close it.

## Dependencies

- The sandbox command service for connection information, guest workspace discovery, launching the native terminal, and launching VS Code.
- The dashboard, which selects the sandbox, stores the remembered open method, and owns the OpenCode Desktop dialog.
- Setup, which configures SSH access automatically after sign-in.

## Testing notes

- Use `pnpm test:properties both fuzzConnect` to explore the open options menu and check the split button layout. The `connection` check exercises direct launches, SSH instructions and remembered methods.

- The accessibility suite scans the OpenCode Desktop connect dialog with a running sandbox fixture.
- `dashboard-action-focus.test.tsx` covers direct Terminal launch with failure and retry, keyboard navigation and Escape focus restore on the open options menu, direct VS Code launch with persistence and failure retry, and OpenCode Desktop connection-info retry focus.
- Choose **VS Code** from either dashboard chevron and check that `open_vscode` is requested once with no dialog; reload and verify the inspector shows **VS Code** and the row's **Open** launches it again. On a packaged build check VS Code opens a new window at the guest workspace, including a host-linked sandbox whose guest path differs from the host path and a mountless sandbox.
- Rust tests cover the managed SSH alias, guest workspace command arguments, rejecting stopped sandboxes before calling `sbx exec`, VS Code URI escaping, new-window arguments, terminal launcher argument handling, and a fake VS Code executable on Unix. Platform executable discovery, AppleScript/PowerShell escaping, and actual VS Code Remote – SSH connections need platform smoke tests.
