# Updates

Updates lets Sandy check GitHub releases, review sanitized release notes, download and install a signed update, and restart into the new version. A quiet startup probe also marks the rail when a newer version exists.

## Sub-features

- `updates-probe` — the rail runs a silent update check at startup, marks the version label when an update is available, and turns the footer strip under the rule into the shortcut that opens Settings. The strip reserves its height from first paint, so a late version read or probe cannot move the Settings item above it.
- `updates-check` — the Settings card checks once per app session and offers a manual **Check for updates**.
- `updates-available` — an offer names the new version and offers **Download update**, **See changes**, or **Not now**.
- `updates-notes` — release notes render as sanitized markdown in a dialog; external links go to the system browser.
- `updates-download` — the download shows determinate or indeterminate progress and cannot be cancelled.
- `updates-install` — installing is announced, then **Restart now** is offered for the installed version.
- `updates-errors` — a failed check is retryable unless the updater configuration is disallowed; that variant has no retry.

## How to get to it (user POV)

- Open `/?testing=update`; the rail shows an update marker on a clickable version label, and the Settings card offers Sandy 0.2.0. The whole footer strip under the rule is the shortcut, including the space around the label. Below 980px only the icon is visible; the accessible name still includes the version. The footer reserves that height before the marker exists, so Settings keeps its position even when the probe answers late.
- Click the marked version label, or choose **Settings** in the rail; the Updates card is the first card.
- Open `/?testing=ready` for the no-update state.

## Driving it with Playwright

Preconditions:

- Run inside `withSandy("update", async ({ page, capture, report }) => { ... })`; the doctor gates and the rail shows the marked version button.
- The mock serves update 0.2.0 with release notes beginning `## What's new`; the download is five progress chunks followed by install.
- Opening Settings for the first time automatically checks and offers **Download update**; no manual check is needed.
- Every journey starts from a fresh reload; the automatic card check runs once per app session.

- **See the installed version.** With no update, `await page.getByText("You’re running Sandy 0.1.0.").waitFor()` under the Updates heading; it is plain text, and the card has no version badge.
- **Open Settings from the rail marker.** Wait for the labelled version button with `await page.getByRole("button", { name: /update available.*Open Settings to update/ }).waitFor()`, then click it: `await page.getByRole("button", { name: /update available.*Open Settings to update/ }).click()`. Assert the heading `Settings` and the Updates card appear.
- **Click the empty part of the footer.** Reload, then click inside `.railfoot` away from the version text, e.g. the strip's bottom-right corner with `page.mouse.click`. The Settings view opens on the Updates card, proving the whole area under the rule is the target rather than just the label.
- **See the offer.** After a fresh `update` load, the card's automatic check runs on first open. Wait for the Updates card text `/Sandy 0\.2\.0 is available/` and the buttons **Download update**, **See changes**, and **Not now**, without clicking **Check for updates**.
- **Read the notes.** Click **See changes**: `await page.getByRole("button", { name: "See changes" }).click()`. Assert the dialog `Changes in Sandy 0.2.0`, the rendered heading `What's new`, and the bullets `Faster sandbox refreshes` and `Clearer setup guidance`. Close it with **Close changelog**; the offer remains.
- **Dismiss the offer.** Click **Not now**: `await page.getByRole("button", { name: "Not now" }).click()`. The card returns to **Check for updates** with no offer. Click that button to check again; the offer returns because 0.2.0 is still installable.
- **Download and install.** Click **Download update**: `await page.getByRole("button", { name: "Download update" }).click()`. Wait for the progressbar and `Downloading…`, then `Installing update…`, then the text `/Sandy 0\.2\.0 is installed/` and the **Restart now** button. Calls contain `plugin:updater|download_and_install`.
- **Restart.** Click **Restart now**: `await page.getByRole("button", { name: "Restart now" }).click()`. Wait for `plugin:process|restart` to appear in `window.sandyTesting.calls`; the relaunch is asynchronous. The mock restart is a no-op, so the card remains in the ready state.
- **Return from a settings pane.** Open **Advanced**: `await page.getByRole("button", { name: /Advanced/ }).click()`, and wait for its pane. Click the rail version button again: `await page.getByRole("button", { name: /update available/ }).click()`. The pane closes, and the remounted Updates card is on its idle **Check for updates** state.
- **Keyboard.** Leave Settings with `await page.getByRole("button", { name: /^Sandboxes/ }).click()`, focus the version button with `await page.getByRole("button", { name: /update available/ }).focus()`, and press `Enter` with `await page.keyboard.press("Enter")`; Settings opens on the Updates card.
- **No update.** Run `withSandy("ready", ...)`, assert `await page.getByText("v0.1.0", { exact: true }).waitFor()` and `await page.getByRole("button", { name: /update available/ }).count()` is `0`; the footer version is plain text, not a button. Go to Settings and assert the Updates card shows `You’re running Sandy 0.1.0.` and settles on **Check for updates** with no offer and no error. Click it: `await page.getByRole("button", { name: "Check for updates" }).click()`; the card returns to idle. Calls contain `plugin:updater|check` from both the rail probe and the card.
- **Retryable check error.** In a `withSandy("update", ...)` callback, navigate with the hash override `{ "plugin:updater|check": { "error": "network unreachable" } }` and open Settings. Assert the alert `Sandy could not check for updates.` containing `network unreachable` and a **Try again** button. Click it; calls contain another `plugin:updater|check`.
- **Non-retryable error.** Navigate with `{ "plugin:updater|check": { "error": "update endpoint is not allowed" } }`. The alert title is `Updating is not available.` and there is no **Try again** action.
- **Sanitized notes.** Navigate with a `plugin:updater|check` result whose `body` includes `<script>`, an `onerror` image, and a `javascript:` link. Open **See changes**; the dialog renders the harmless markdown but no script, event-handler attribute, or unsafe link survives.
- **Proof.** Use `capture("update-notes")` or `capture("update-ready")`, set `report.action` and `report.expected`, and attach `report.aria = await page.locator("dialog").ariaSnapshot()`. `report.calls` must contain `plugin:updater|check`, `plugin:updater|download_and_install`, and `plugin:process|restart` for a full install.

## Gotchas

- The automatic card check is once per app session. Moving between Settings and another page does not re-check; **Not now** needs an explicit **Check for updates** or a reload to see the offer again.
- The rail probe and the Settings card are separate checks, so a fresh `update` load records more than one `plugin:updater|check`.
- The rail marker stays after **Not now** or an install. The shortcut still opens the Updates card, but it returns at the idle **Check for updates** state because the automatic card check runs once per app session.
- Clicking the shortcut while a settings pane is open closes the pane so the Updates card is visible.
- Testing mode cannot restart or install anything. **Restart now** only records `plugin:process|restart`; the app stays on the ready card.
- The mock sends all progress chunks quickly. Wait for the `progressbar` and the installing/ready text rather than asserting a specific percentage or a fixed delay.
- There is no cancel action. Leaving the card unmounts the progress display while the mock download continues; the restart prompt only exists while the card is mounted.
- `See changes` is shown only when the release body is non-empty. The notes are metadata, not signature-covered content, so sanitization must be checked with hostile markup, not assumed from the fixture.
- A `{ "pending": true }` check leaves the card spinning; it cannot be settled and requires a reload.
- The real signed update, installer, and relaunch are outside testing mode and need a packaged build.
