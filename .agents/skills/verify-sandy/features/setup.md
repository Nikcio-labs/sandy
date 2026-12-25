# Setup

Setup is the dedicated first-run window: it installs the `sbx` CLI, signs the user in to Docker, and hands control to the main window when the steps are done. The dashboard also reopens setup when the CLI is missing or the user is signed out, and a finished pass returns to a fresh dashboard in the same tab. When setup is complete but clipboard image pasting is off, the main window shows a one-time tip in the lower-left corner.

## Sub-features

- `setup-install` — a missing CLI shows the install step; the installer opens in a terminal and **Check install** re-runs the check.
- `setup-login` — an installed but signed-out CLI starts at the sign-in step; signing in also starts SSH setup in the background.
- `setup-clipboard-tip` — with setup complete and image pasting off, the main window shows a dismissible tip; closing it or choosing **Open Settings** records the dismissal.
- `setup-finish` — a finished pass says whether steps remain and offers **Start using Sandy**.
- `setup-route` — a complete setup hands off to the main window; setup and login presets default to the setup window.
- `setup-banner` — an incomplete setup on the dashboard shows **Finish setup**, which swaps the same tab to the wizard; finishing returns to a banner-free dashboard.

## How to get to it (user POV)

- Open `/?testing=setup` with the CLI missing; the setup window opens at the install step.
- Open `/?testing=login` with the CLI installed and signed out; the setup window opens at the sign-in step.
- Add `&window=main` to either preset to see the dashboard and its **Finish setup** banner.
- Open `/?testing=ready&window=setup` to exercise the completed-setup handoff.
- Open `/?testing=ready&window=splash` to preview the startup boot splash graphic.
- Open `/?testing=clipboard` to see the one-time clipboard tip in the main window.
- In the app, dashboard banner → **Finish setup**.

## Driving it with Playwright

Preconditions:

- Run inside `withSandy("setup", ...)` or `withSandy("login", ...)`; the doctor gates on the setup window and expected step.
- The setup window is visible (`.setupwindow`); there is no `.rail`.
- Every journey starts from a fresh reload of its scenario URL.

- **See the install step.** Open `/?testing=setup`. Assert `page.getByRole("heading", { name: "Install the sbx CLI" })` and the buttons `Install sbx` and `Check install`. The step list exposes `Step 1: Install sbx` and `Step 2: Sign in`.
- **Open the installer.** Click **Install sbx**: `await page.getByRole("button", { name: "Install sbx", exact: true }).click()`. The exact name avoids the `Step 1: Install sbx` step button. The button becomes `Reopen install`; `window.sandyTesting.calls` contains `open_installer_terminal`. No terminal opens in the browser.
- **Check the install.** Click **Check install**: `await page.getByRole("button", { name: "Check install", exact: true }).click()`. The step shows `Done — you’re good to go.` and calls include another `check_setup`. Use `await page.getByRole("button", {name:"Continue"}).click()` to advance to sign-in.
- **Reach sign-in.** Click `Step 2: Sign in`: `await page.getByRole("button", { name: "Step 2: Sign in" }).click()`. Assert `page.getByRole("heading", { name: "Sign in to Docker" })` and the `Sign in` button.
- **Sign in.** Click **Sign in**: `await page.getByRole("button", { name: "Sign in", exact: true }).click()`. Wait for `Done — you're good to go.`; calls contain `login` and `setup_ssh`. The automatic SSH attempt is proof-of-call, not a visible terminal.
- **Pending sign-in escape.** Run `withSandy("login", ...)`, set the pending override `await page.evaluate(() => window.sandyTesting.setOverrides({ login: { pending: true } }))`, and click **Sign in**. The primary button disables with a spinner and `aria-busy="true"`, while `Step 1: Install sbx`, `Step 2: Sign in`, `Back`, `Decide later`, and `Set up later` stay enabled. **Back** and the step buttons navigate away, **Decide later** shows the remaining-step summary, and **Set up later** calls `reveal_main` and hides the setup window even though the login invoke never settles.
- **Finish.** After sign-in the next action is **Finish setup**: `await page.getByRole("button", { name: "Finish setup" }).click()`. The summary heading matches `/You.re all set/`; choose **Start using Sandy**. Calls contain `reveal_main`, and `.setupwindow` disappears because the window handed off.
- **Login preset starts signed out.** Run `withSandy("login", ...)`. The wizard starts at `Sign in to Docker` with `Step 1: Install sbx` marked complete. Repeat the sign-in and finish steps; calls show `login` and `setup_ssh` but no `open_installer_terminal`.
- **Dashboard banner and return.** Run `withSandy("login", ...)`, then `await page.goto(page.url() + "&window=main")`. Confirm the setup banner and `web` row. Click **Finish setup**: `await page.getByRole("button", { name: "Finish setup" }).click()`. The same tab shows `Sign in to Docker`; calls contain `open_setup_window`. Sign in, click **Finish setup**, then **Start using Sandy**. The dashboard returns without the setup banner. Calls contain `login`, `setup_ssh`, and `reveal_main`.
- **Clipboard tip.** Run `withSandy("clipboard", ...)`. The main window shows the status notice `Clipboard image pasting tip` with the text `Paste screenshots into agent chats`. Dismiss it: `await page.getByRole("button", { name: "Dismiss clipboard tip" }).click()`. The tip disappears; calls contain `get_preferences` and `dismiss_clipboard_tip`.
- **Open Settings from the tip.** From a fresh `clipboard` reload, click **Open Settings** inside the tip: `await page.getByRole("status", { name: "Clipboard image pasting tip" }).getByRole("button", { name: "Open Settings" }).click()`. The Settings heading appears, the tip is gone, and calls contain `dismiss_clipboard_tip`.
- **Completed setup hands off.** Run `withSandy("ready", ...)`, then `await page.goto(page.url() + "&window=setup")`. The check finds nothing to do and swaps the same tab to the main window: `.rail` and `Your sandboxes` appear, `.setupwindow` is gone, and calls contain `reveal_main`.
- **Startup boot splash.** Run `withSandy("ready", ...)`, then `await page.goto(page.url() + "&window=splash")`. Assert `page.getByRole("status")` contains `Getting Sandy ready…`, the root document carries `.splash-window-root` for transparent framing before the splash paints, and `getComputedStyle(document.body).backgroundColor` is transparent rather than the paper background.
- **Proof.** Use `capture("setup-signed-in")` or `capture("setup-returned")`, set `report.action` and `report.expected`, and attach `report.aria = await page.locator("#root").ariaSnapshot()`. `report.calls` must show `open_installer_terminal`, `check_setup`, `login`, `setup_ssh`, and `reveal_main` as applicable.

## Gotchas

- `setup` and `login` default to the setup window; without `window=main` you cannot see the dashboard banner or the clipboard tip.
- Testing mode renders one window at a time in one tab. **Finish setup** calls `open_setup_window` and **Start using Sandy** calls `reveal_main`; both re-render the same tab rather than opening or closing an OS window. Do not wait for a popup or a second page.
- The wizard has two steps, so after sign-in the primary action is **Finish setup**, not **Continue**.
- The clipboard tip's dismissed preference is session-only in the browser mock, so a reload shows it again by design. Real persistence is covered by the backend preference tests.
- The clipboard tip appears in the lower-left corner on every main-window page; use the rail to check it does not block the page header's primary action.
- The return to the dashboard is a fresh mount against the shared bridge, so the setup status now reports signed in and the banner is gone. If the pass left a step undone, the banner can still appear.
- **Continue** replaces both install actions once the CLI is detected.
- In testing mode **Install sbx** only flips fixture state; it cannot open a real terminal, and **Check install** is what makes the CLI appear installed.
- `setup_ssh` runs automatically after a successful sign-in. Its visible success line also depends on the setup status prop, which can stay stale inside a pass; assert the `setup_ssh` call instead of relying on the SSH success sentence.
- The mock setup check keeps the pristine status for the window, so step completion is local to the wizard until it hands off. Reload restores the preset (CLI missing or signed out).
- Headings use curly apostrophes (`You’re all set`, `Done — you’re good to go.`). Use regular expressions.
- `window=setup` with `ready` intentionally hands off to the main window instead of showing the wizard; do not treat the missing setup UI as a broken route.
