# Setup

Setup prepares a computer for Docker Sandboxes in its own borderless, draggable window: install `sbx`, sign in to Docker, and configure SSH in the background.

```mermaid
%% title: First-run setup flow
flowchart LR
  splash["Boot Splash"] --> check["Check Setup"]
  check -->|Ready| main["Main Window"]
  check -->|Missing / Signed out| wizard["Setup Wizard"]
  check -->|Check failed| settings["Settings Error"]
  wizard -->|Install / Sign in| main
```

## First run and boot splash

- The frameless, transparent, always-on-top splash window floats the animated icon while the first check runs (static under reduced motion). Its root is transparent from first paint so no opaque flash appears.
- If setup is complete, the splash closes and the main window opens. If work remains, the setup window closes the splash and shows the wizard. If the check itself fails, the main window opens on Settings so the user is never trapped.
- Closing the setup window quits Sandy; if the OS destroys the window unexpectedly, Sandy falls back to showing the main window.

## Wizard steps

The wizard starts at the first unfinished step, marks completed step numbers with checks, and lets users step back to review.

| Step | Behavior |
| --- | --- |
| **Install `sbx`** | Opens a visible platform terminal for `sudo`/Homebrew/WinGet prompts. After opening it, **Check install** becomes primary; once verified, **Continue** replaces it. Unsupported platforms show manual install guidance. |
| **Sign in to Docker** | Runs `sbx login` (browser OAuth). Zero exit counts as signed in. Step errors appear open under **View error details** in a scrollable, focusable preview. |

- **Background SSH setup.** Runs once automatically after sign-in completes. Failure shows a quiet `sbx setup ssh` note and never blocks setup.
- **Always deferrable.** **Decide later** and **Set up later** work at any time, including while browser OAuth is pending. Leaving while sign-in is pending clears the UI spinner and ignores the late result.
- **Double-click guard.** Synchronous activation guards prevent a double-click on a step transition from accidentally firing controls on the next step (`event.detail > 1`), while deliberate single clicks respond immediately.
- **Clipboard image-paste tip.** Once setup finishes and `clipboard.imagePaste` is off, the main window shows a one-time lower-left tip linking to **Settings → Sandbox settings**. Dismissing or opening Settings saves the flag in `preferences.json`; corrupt or missing preferences simply allow the tip to reappear until dismissed.

## Reopening and status rules

- The dashboard setup banner reopens the kept-alive setup window when `sbx` is missing or signed out. Setup re-checks on window focus, hands straight back if already complete, and notifies the main window to re-check on exit.
- Temporarily unavailable checks report as **unknown**, never as signed out or disabled, and keep the previously verified state while `sbx` stays installed.
- `Authentication` diagnose output is the only non-interactive sign-in check (never runs `sbx login` as a probe). A failing SSH config check is downgraded to a warning so existing `.ssh` entries cannot block setup.
- Concurrent checks across setup and main share one backend run with a 25s backend deadline (35s frontend safety net) and a 5s daemon probe reuse window; if `sbx` is missing or diagnose fails, the clipboard probe is skipped.

## Dependencies

- Sandbox status/command services (`check_setup`, diagnose, login, settings, `setup_ssh`).
- Preferences store (`preferences.json`) and platform terminal launchers.
- App shell (splash/window routing, clipboard tip), Dashboard banner, and Settings error recovery.

## Testing notes

- Run `pnpm test:properties both fuzzSetup`, `setup` (prerequisite gating and double-click guard), and `pendingSignIn` (navigable while OAuth waits).
- Preview `?testing=login&window=main`, `?testing=clipboard`, and `?testing=ready&window=splash` in [testing mode](../testing-mode.md).
- Cover missing CLI, signed-out, unknown check results preserving prior verified state, failed check routing to Settings, tip visibility/dismissal, and transparent splash first paint.
- Run `cargo test --all-targets` in `src-tauri` for diagnose parsing, daemon reuse, SSH downgrade, executable discovery, and preference persistence. Smoke-test the terminal installer and browser OAuth manually per OS.
