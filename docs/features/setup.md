# Setup

Setup gets a computer ready to run Docker Sandboxes: it installs the `sbx` CLI, signs the user in to Docker, and configures SSH access in the background. It runs in its own window, separate from the app shell, so the main window is never shown half-configured. The setup feature owns that window and the setup-status state the app shell and Settings use.

## First run

1. The boot splash is the only visible window while the first setup check runs.
2. If the required steps are already complete, the setup window hands control to the main window and hides itself.
3. If work is outstanding, the setup window closes the splash and shows the wizard. The main window stays hidden underneath.
4. If the setup check itself fails (for example the CLI crashes), the main window is revealed instead of trapping the user in setup. Settings owns the error and retry path.

The splash is a frameless, transparent, always-on-top window that floats an animated version of the Sandy app icon over the desktop while the initial check runs (under reduced motion it renders the completed static icon graphic with the status text intact). Because it is always-on-top, the setup window must close it before showing the wizard. Closing the setup window with its own close button quits Sandy; the app intentionally does not reveal a main window that the user just tried to dismiss. If the window is destroyed by the OS instead, the app falls back to revealing the main window so it cannot remain invisibly running.

The window is borderless, so its header is the drag region the user moves it by.

## Wizard steps

The numbered **Install sbx** and **Sign in** buttons show the current step and replace the number with a check when complete. After opening the installer, **Check install** becomes the primary action. Once installation is confirmed, **Continue** replaces the install controls and takes you to sign-in.

The wizard starts at the first unfinished step and lets the user move back to review earlier ones.

| Step | What happens |
| ---- | ------------ |
| Install `sbx` | Opens a visible terminal running the platform installer. The user answers password, Homebrew, or WinGet prompts there; Sandy cannot capture that terminal. The user then clicks **Check install**, which re-runs the setup check. |
| Sign in to Docker | Runs `sbx login`, which opens the browser OAuth flow and returns when it completes. A zero exit counts as success, including the CLI's "already signed in" case. |

Installing through a visible terminal is deliberate: sudo and WinGet prompts need a real console. Platforms the installer does not support get an explicit message pointing at Docker's manual instructions rather than a failed silent install.

SSH setup is not a wizard step. It needs an authenticated CLI but no decisions, so it runs once in the background as soon as sign-in completes. Success appears as "SSH access is set up". Failure is a quiet note telling the user they can run `sbx setup ssh` later; it never blocks setup or traps the user on a step they cannot finish.

Every step can be deferred: `Decide later` passes a pending step and `Set up later` leaves the wizard at any point. Install and sign-in decide first-run routing and the dashboard's setup banner. When the wizard finishes with work left, the summary says how many steps remain and still offers **Start using Sandy**.

## Clipboard image-paste tip

Clipboard image pasting is not a setup step. Once setup has confirmed the CLI is installed and the user is signed in, the main window shows a one-time tip in the lower-left corner when the CLI reports `clipboard.imagePaste` as off. The tip explains where to turn it on: **Open Settings** goes to Settings, where **Sandbox settings** has the switch.

Dismissing the tip, or choosing **Open Settings**, records the decision in `preferences.json` in the app data directory, so it is not shown again. The tip appears only after setup is complete and the CLI reports (or last reported) the setting as off. A missing or corrupt preferences file is treated as not yet dismissed, so the tip can appear again on later launches until it is dismissed, which rewrites the file; a failed dismissal write likewise only means it may return on a later launch. If the preferences command itself fails, the tip stays hidden for that session.

## Reopening setup

The setup window stays alive after its first pass. The dashboard's setup banner reopens it when the CLI is missing or the user is not signed in. On focus, the setup window re-runs the check rather than replaying a stale verdict. A check that finds nothing to do before the wizard is shown hands straight back to the main window; a reopened window also tells it to re-check. Once the wizard has been shown, leaving it (**Start using Sandy** or **Set up later**) hands off and tells the main window to re-check.

## Setup status

- A check whose answer is temporarily unavailable is reported as unknown, never as "signed out" or "disabled". In the main window's shared status, an unavailable check keeps its previously verified value while the CLI remains installed.
- The CLI's `Authentication` diagnose result is the only non-interactive sign-in detector; Sandy does not probe `login` because that would block on the browser flow.
- A failing SSH client-config check is treated as set up and downgraded to a warning. The check has a known false alarm when the user has other `.ssh` host entries, so it must not become an unfinishable setup step.
- Check failures that do affect setup appear in Settings as "Some setup checks are temporarily unavailable", not as a forced sign-out.
- Reads are bounded. Sandy stops an `sbx` read that has not answered after 45 seconds, and the daemon start the check dispatches is bounded the same way, so the startup check completes instead of waiting forever: the splash clears, and any check it could not verify is reported as temporarily unavailable. An answer that arrives after the deadline is ignored, and the next check, focus event or **Try again** starts a new CLI read.
- The main and setup windows each check at startup. Concurrent requests within one window share a check. If `sbx` is missing, the check stops there; otherwise it runs diagnostics and reads the clipboard setting, reusing a confirmed daemon probe for up to five seconds. Setup-window focus, wizard actions, the handoff back to the main window and explicit retries can trigger another check. There is no setup timer.

## Dependencies

- The sandbox status and command services for installation checks, diagnose, login, settings, and SSH setup.
- Sandy's preferences store, which records a dismissed clipboard tip.
- Platform terminal launchers for the installer (macOS Terminal, Windows Terminal or PowerShell, Linux terminal emulators).
- The app shell, which decides when setup owns the screen, renders the one-time tip, and navigates it to Settings.
- The dashboard, which reopens setup from its banner.
- Settings, which displays setup-check failures and has the `clipboard.imagePaste` switch the tip points at.

## Testing notes

- In [browser testing mode](../testing-mode.md), start at `?testing=login&window=main`, select **Finish setup**, sign in, and finish the wizard. The same tab returns to the dashboard with the setup banner gone.
- Open `?testing=clipboard` to see the one-time tip against a ready dashboard. Dismissing it hides the tip and calls `dismiss_clipboard_tip`; the browser mock keeps the preference for the session only, so a reload shows the tip again by design.
- Open `?testing=ready&window=splash` to preview the animated boot splash in a browser tab.
- The browser-mode accessibility suite mounts the setup window with mocked setup statuses for the install step and a wizard with pending steps, scans both boot splash variants (in-window and transparent), and scans the clipboard tip in the main window.
- Cover at least: CLI missing, CLI installed but signed out, the tip with image pasting off, the tip hidden while the setting is on or signed out, a failed check, a check that returns unknown values after a previously successful one, a check whose `sbx` read Sandy has to stop, and a rejected check. Verify that unknown is not rendered as signed out, and that a rejected check reveals the main window with **Try again** starting a new check.
- Backend preference tests cover a missing file, a persisted dismissal, the exact IPC key, a corrupt file, an unreadable path, and a failed write. Backend mock-CLI tests cover diagnose parsing, daemon startup and the reuse window, the SSH false-alarm downgrade, missing CLI short-circuiting, and platform executable discovery. Run them from `src-tauri` with `cargo test --all-targets`.
- Smoke-test the installer and the browser sign-in on each platform; neither can run meaningfully in CI.
