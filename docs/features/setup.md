# Setup

Setup gets a computer ready to run Docker Sandboxes: it installs the `sbx` CLI, signs the user in to Docker, configures SSH access, and offers to turn on clipboard image pasting. It runs in its own window, separate from the app shell, so the main window is never shown half-configured. The setup feature owns that window and the setup-status state the app shell and Settings use.

## First run

1. The boot splash is the only visible window while the first setup check runs.
2. If the required steps are already complete, the setup window hands control to the main window and hides itself.
3. If work is outstanding, the setup window closes the splash and shows the wizard. The main window stays hidden underneath.
4. If the setup check itself fails (for example the CLI crashes), the main window is revealed instead of trapping the user in setup. Settings owns the error and retry path.

The splash is always-on-top, so the setup window must close it before showing the wizard. Closing the setup window with its own close button quits Sandy; the app intentionally does not reveal a main window that the user just tried to dismiss. If the window is destroyed by the OS instead, the app falls back to revealing the main window so it cannot remain invisibly running.

## Wizard steps

The wizard starts at the first unfinished step and lets the user move back to review earlier ones.

| Step | Required | What happens |
| ---- | -------- | ------------ |
| Install `sbx` | Yes | Opens a visible terminal running the platform installer. The user answers password, Homebrew, or WinGet prompts there; Sandy cannot capture that terminal. The user then clicks **Check install**, which re-runs the setup check. |
| Sign in to Docker | Yes | Runs `sbx login`, which opens the browser OAuth flow and returns when it completes. A zero exit counts as success, including the CLI's "already signed in" case. |
| Enable image pasting | No | Sets `clipboard.imagePaste` through the CLI. It is offered only after sign-in because the CLI command requires authentication. |

Installing through a visible terminal is deliberate: sudo and WinGet prompts need a real console. Platforms the installer does not support get an explicit message pointing at Docker's manual instructions rather than a failed silent install.

SSH setup is not a wizard step. It needs an authenticated CLI but no decisions, so it runs once in the background as soon as sign-in completes. Success appears as "SSH access is set up". Failure is a quiet note telling the user they can run `sbx setup ssh` later; it never blocks setup or traps the user on a step they cannot finish.

Every step can be skipped for later (`Set up later`, `Decide later`, or `Skip for now`). Only install and sign-in count as required for "ready": they decide first-run routing and the dashboard's setup banner. The optional image-paste step is never allowed to block the app. When the wizard finishes with required work left, the summary says how many steps remain and still offers **Start using Sandy**.

## Reopening setup

The setup window stays alive after its first pass. The dashboard's setup banner reopens it when the CLI is missing or the user is not signed in. On focus, the setup window re-runs the check rather than replaying a stale verdict. If required setup is complete but the optional step is still open, the window may show that last step; if everything is done, it hands straight back to the main window.

## Setup status

- A check whose answer is temporarily unavailable is reported as unknown, never as "signed out" or "disabled". In the main window's shared status, an unavailable check keeps its previously verified value while the CLI remains installed.
- The CLI's `Authentication` diagnose result is the only non-interactive sign-in detector; Sandy does not probe `login` because that would block on the browser flow.
- A failing SSH client-config check is treated as set up and downgraded to a warning. The check has a known false alarm when the user has other `.ssh` host entries, so it must not become an unfinishable setup step.
- Check failures that do affect setup appear in Settings as "Some setup checks are temporarily unavailable", not as a forced sign-out.
- The main and setup windows each check at startup. Concurrent requests within one window share a check. If `sbx` is missing, the check stops there; otherwise it runs diagnostics and reads the clipboard setting, reusing a confirmed daemon probe for up to five seconds. Setup-window focus, wizard actions, the handoff back to the main window and explicit retries can trigger another check. There is no setup timer.

## Dependencies

- The sandbox status and command services for installation checks, diagnose, login, settings, and SSH setup.
- Platform terminal launchers for the installer (macOS Terminal, Windows Terminal or PowerShell, Linux terminal emulators).
- The app shell, which decides when setup owns the screen, and the dashboard, which reopens setup from its banner.
- Settings, which displays setup-check failures and retries on request.

## Testing notes

- In [browser testing mode](../testing-mode.md), start at `?testing=login&window=main`, select **Finish setup**, sign in, and finish the wizard. The same tab returns to the dashboard with the setup banner gone.

- The browser-mode accessibility suite mounts the setup window with mocked setup statuses for both the install step and a wizard with pending steps.
- Cover at least: CLI missing, CLI installed but signed out, optional step incomplete with required complete, a failed check, and a check that returns unknown values after a previously successful one. Verify that unknown is not rendered as signed out.
- Backend mock-CLI tests cover diagnose parsing, daemon startup and the reuse window, the SSH false-alarm downgrade, missing CLI short-circuiting, and platform executable discovery. Run them from `src-tauri` with `cargo test --all-targets`.
- Smoke-test the installer and the browser sign-in on each platform; neither can run meaningfully in CI.
