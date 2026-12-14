# Settings

Settings is the app's configuration area: kit providers, stored secrets, the generic sandbox-settings editor, and the diagnostic log, with the Updates card above them. It also surfaces setup-check failures and retries; first-run setup lives in its own window.

## Sub-features

- `settings-navigation` — the home list opens one pane at a time; **Back to …** returns to the list, and leaving Settings closes the pane.
- `settings-providers` — edit, enable, rename inline, version (combined combobox + refresh), save, and validate GitHub repository and local folder kit providers (**Add GitHub repo** and **Add local folder**); this is the only place they are edited, while Create toggles the saved ones per template. An enabled GitHub provider missing from the sandbox's trusted providers offers **Add to trusted providers**; local folder providers need no remote trust or version fetch.
- `settings-secrets` — list secrets by scope, add a secret, replace a write-only value, and remove it.
- `settings-sandbox` — edit every CLI setting by its reported type; booleans apply immediately, other values use **Apply** and **Reset**, JSON values use a full-width monospaced editor that grows with its content, and number/JSON drafts show their validation error as you type. **Apply** reuses the same numeric rules, so fractional or out-of-range integers never reach the CLI.
- `settings-managed` — a setting the CLI could not read shows its error instead of a control.
- `settings-advanced` — read the diagnostic log, filter errors, clear it, and copy/open its folder.
- `settings-setup-check` — a failed setup check shows **Try again**; temporarily unavailable checks show **Check again**.

## How to get to it (user POV)

- Choose **Settings** in the rail, or click the marked version label when an update is available.
- Settings home → **Kit providers**, **Secrets**, **Sandbox settings**, or **Advanced**.
- The Updates card is on the same home screen; see [Updates](./updates.md).

## Driving it with Playwright

Preconditions:

- Run inside `withSandy("ready", async ({ page, capture, report }) => { ... })`; the doctor gates.
- The fixture provides one GitHub provider (`nikcio/docker-sandboxing` with real tags up to `v4.0.0`), the full `sbx settings ls --json` setting list (including unavailable administrator settings), an empty secret list, and a three-entry diagnostic log.
- Every journey starts from a fresh reload; provider, secret, and setting edits are in-memory.

- **Open a pane.** Click `await page.getByRole("button", { name: "Settings", exact: true }).click()` and `await page.getByRole("button", { name: /Kit providers/ }).click()`. Assert the pane `Kit providers` and choose `Back to Settings`; focus returns to the Kit providers row.
- **Alignment.** At a wide viewport (e.g. 1600×900), the `Settings` heading, the home card, and each pane's title and body share one left edge with the `Templates` heading and panel. Measure the `h1` and `.panehead-inner` boxes rather than eyeballing a screenshot.
- **Save a provider.** Open Kit providers and wait for the `Version` combobox to contain `v4.0.0`. Click `await page.getByRole("button", { name: "Rename nikcio/docker-sandboxing" }).click()` and fill `Display name` with `Verify provider`: `await page.getByRole("textbox", { name: "Display name" }).fill("Verify provider")`. Click **Save providers**: `await page.getByRole("button", { name: "Save providers" }).click()`. The status reads `Provider configuration saved to disk.` and calls contain `save_providers` (plus `provider_versions` from the automatic fetch).
- **Add a local kit folder provider.** In Kit providers click `await page.getByRole("button", { name: "Add local folder" }).click()`. Assert the `Local folder` badge and no **Add to trusted providers** or **Refresh versions** controls. Click `await page.getByRole("button", { name: "Browse…" }).click()` to fill `/home/user/kits/local-mixins` and update the card title to `local-mixins`. Click **Save providers**; calls contain `pick_kit_folder` and `save_providers`.
- **Trust an enabled provider.** The fixture's repository is already trusted, so no suggestion appears. Override `{ "trusted_sources": { "result": [] } }` before opening Settings: the enabled provider shows **Add to trusted providers**. Click it (`await page.getByRole("button", { name: "Add to trusted providers" }).click()`); calls contain `trust_source` and the button disappears after the trust list reloads. Disabling the provider does not call `trust_source` or remove the trusted repository.
- **Provider validation.** Clear `Repository`: `await page.getByRole("textbox", { name: "Repository" }).fill("")`, then click **Save providers**. Assert the alert `Provider configuration needs attention.` containing `Give each provider a valid repository before saving.` No `save_providers` call is made for the invalid submission.
- **Add a secret.** Back to Settings → **Secrets**. Assert the note `The CLI reported no stored secrets.` Choose **Add secret**, then fill the dialog: `await page.getByRole("combobox", { name: "Scope" }).fill("global")`, `await page.getByRole("combobox", { name: "Secret name" }).fill("github")`, and `await page.getByRole("dialog", { name: "Add secret" }).getByLabel("New value").fill("synthetic-token")`. Click the dialog's **Add secret**: `await page.getByRole("dialog", { name: "Add secret" }).getByRole("button", { name: "Add secret", exact: true }).click()`. The `Global (all sandboxes)` group shows `github` with `(stored)`; calls contain `set_secret` and the list reloads.
- **Remove the secret.** Click the row's **Remove**, confirm `Remove github?`, and click **Remove secret**. The pane returns to the empty note and calls contain `remove_secret`.
- **Toggle a boolean setting.** Open Sandbox settings and wait for the rows. The `clipboard.imagePaste` switch starts checked (fixture override `true`). Click it: `await page.getByRole("switch", { name: "clipboard.imagePaste" }).click()`. The switch becomes unchecked and calls contain `set_setting`. Click the switch row's **Reset**: `await page.locator("article.setting", { hasText: "clipboard.imagePaste" }).getByRole("button", { name: "Reset" }).click()`. The override is removed and the switch evaluates the fixture default `false`, so it stays unchecked; calls contain `unset_setting`.
- **Reject an invalid number.** Fill `4.5` into `daemon.log.maxBackups`: the row shows `Enter a whole number for this int setting.` and **Apply** appears. Click Apply; the alert repeats the message and no `set_setting` call is made. Fill `9007199254740993` to check the same for an integer that cannot be stored exactly. The draft stays in place so it can be corrected.
- **Apply a number.** Verify `daemon.log.maxBackups` starts at 3 with no actions. `await page.getByRole("spinbutton", { name: "daemon.log.maxBackups" }).fill("8")` reveals **Apply**. Click it with `await page.locator("article.setting", { hasText: "daemon.log.maxBackups" }).getByRole("button", { name: "Apply" }).click()`. The row gains the `override` badge and **Reset**, the input reads 8, and calls contain `set_setting`. **Reset** restores the default 3.
- **Edit a JSON setting.** The `kit.allowedSources` textarea spans the full row and shows the whole fixture array without clipping. Fill `[` with `await page.getByRole("textbox", { name: "kit.allowedSources" }).fill("[")`: the editor gets a red border and the JSON parse error appears inline. Fill `["docker.io/"]`: the error clears and **Apply** appears; click the row's **Apply** and assert the value is saved and calls contain `set_setting`.
- **Unavailable setting.** Fill `Filter settings` with `ssh.autoCreate`: `await page.getByRole("searchbox", { name: "Filter settings" }).fill("ssh.autoCreate")`. The `ssh.autoCreate` row shows the administrator-settings unavailable error and no input or switch.
- **Retry a secret.** Before submitting the add dialog, run `await page.evaluate(() => window.sandyTesting.setOverrides({set_secret:{error:"cannot save"}}))`. Confirm the alert is inside the open dialog. Restore `setOverrides({})`, submit again and verify the stored row appears without entering the value again.
- **Filter the log.** Open Advanced and wait for `page.getByRole("log", { name: "Diagnostic log entries" })` with three entries. Select `Errors only` in the `Show` select: `await page.getByRole("combobox", { name: /^Show\b/ }).click()` then `await page.getByRole("option", { name: "Errors only" }).click()`. Only the `start_sandbox` error entry remains. Click `await page.getByText("More actions").click()` then `await page.getByRole("button", { name: "Clear log" }).click()`; the pane reads `Nothing logged yet.` and calls contain `clear_debug_log`.
- **Setup-check notice.** In a `withSandy("ready", ...)` callback, navigate with the hash override `{ "check_setup": { "result": { "sbx_installed": true, "signed_in": true, "image_paste_on": true, "ssh_set_up": true, "issues": ["Authentication check timed out"] } } }` and open Settings. The status banner `Some setup checks are temporarily unavailable.` contains the issue and offers **Check again**. Click it; calls contain another `check_setup`.
- **Proof.** Use `capture("settings-secret")`, `capture("settings-log")`, or similar, set `report.action` and `report.expected`, and attach the relevant ARIA snapshot. `report.calls` must contain the matching command.

## Gotchas

- The provider version fetch auto-selects `v4.0.0` and marks the editor dirty. Wait for it before saving; otherwise the dirty/version state can race the click.
- The `Version` popup opens below the field when there is room and above it near the bottom edge, shrinking to the space available. At a small window (600×480) assert the list's bounding box is inside the window instead of assuming a direction, and click the last option after scrolling the popup onto it.
- `save_providers` belongs to this pane. Create reads the saved list without writing it, so a Create journey must not produce a provider save. Provider enablement only controls discovery; launch checks `kit.allowedSources`, and disabling a provider never rewrites that trust list.
- Secrets are write-only. The fixture preview is `(stored)`; never paste a real credential, and never expect to read the value back.
- The Add secret comboboxes accept free text. Filling `global` and `github` is enough; the popup does not need an option click.
- The `clipboard.imagePaste` fixture starts as `true` with source `override`, but its default is `false`. **Reset** removes the override and the switch evaluates `false`; do not assert that reset restores `true`. A boolean click applies immediately; other types need **Apply**.
- `ssh.autoCreate` (and its sibling `ssh.default*` / `ssh.workspaceRoot` keys) are deliberately unreadable. They are proof that an unknown value is not rendered as false or empty; do not try to edit them.
- The log is rendered newest first and capped at 300 visible entries. The fixture's error is the `start_sandbox` command; filtering to errors must not remove the filter control or the count.
- Copy and open-folder actions use the real browser clipboard or opener; grant permissions or treat denial as the documented error path.
- Setup check overrides replace the whole status. Include all four verdict fields so the app does not render unrelated unknown states.
- A reload restores the seeded provider, empty secrets, default settings, and full log.
