# Sandy verification map

This directory is the maintained source for verifying Sandy's user-facing behavior. Read this index before driving the app, then use the matching feature file as the recipe. Every recipe runs the real React UI in Sandy's browser testing mode, where the Tauri command bridge is replaced by in-memory fixtures.

## Baseline preconditions

- Run from the repository root; the verification helper starts Vite in-process on a free loopback port.
- Use `withSandy(scenario, drive)` from `verify.mjs` for an automated journey, or `node .agents/skills/verify-sandy/verify.mjs doctor <scenario>` for the read-only gate. The doctor checks `window.sandyTesting`, the docked Testing mode control outside `#root`, the expected fixture, `check_setup`/`sandboxes`, and page/console errors.
- For manual exploration, run `pnpm dev --host 127.0.0.1` and open `/?testing=<preset>` on port 1420.
- The presets are `ready` (setup complete, `web` running, `experiments` stopped), `empty` (no sandboxes), `setup` (CLI missing, setup window), `login` (signed out, setup window), `restart` (sbx updated, daemon restart error on the dashboard), `clipboard` (setup complete with image pasting off, so the one-time tip is visible), `update` (an update is available), and `error` (the sandbox list rejects).
- `setup` and `login` render the setup window by default; the other presets render the main window. Pass `window=main|setup|splash` in a manual URL.
- One tab renders one window at a time. `open_setup_window` and `reveal_main` swap the rendered window in the same tab; testing mode does not create separate OS windows.
- Every reload rebuilds the preset fixtures. In-memory changes (installed, signed in, started, stopped, saved, deleted) are discarded; URL overrides are re-applied.
- Use only synthetic names, paths, and values. Testing mode never runs `sbx`, reaches GitHub, opens a terminal, or installs an update.

## Driving conventions

Wrap each journey in `withSandy`; it launches the server and browser, runs the doctor, and tears both down on every path:

```js
import assert from "node:assert/strict";
import { withSandy } from "./.agents/skills/verify-sandy/verify.mjs";

await withSandy("ready", async ({ page, capture, report }) => {
  await page.getByRole("button", { name: "Settings" }).click();
  await capture("settings");
  report.action = "Open Settings";
  report.expected = "Settings check runs";
  assert(await page.evaluate(() => window.sandyTesting.calls.includes("check_setup")));
});
```

- `withSandy` always opens the scenario's default window. A feature that needs another window or a URL override navigates the provided page once before its actions:

```js
// Main window for the dashboard setup banner.
await page.goto(`${page.url()}&window=main`);
```

```js
// A forced reply: { "result": ... }, { "error": "..." }, or { "pending": true }.
const url = new URL(page.url());
url.hash = `overrides=${encodeURIComponent(JSON.stringify({ sandboxes: { error: "offline" } }))}`;
await page.goto(url.href);
```

After that navigation the doctor has already passed on the default fixture; assert the feature's own state and calls.

- For a temporary failure on a live page, use `page.evaluate(() => window.sandyTesting.setOverrides({ sandboxes: { error: "offline" } }))`; restore with `setOverrides({})`. A pending reply can only be cleared by reload.
- Prefer ARIA roles and accessible names over CSS or DOM position. Quoted names below are literal; curly apostrophes come from the app.
- `window.sandyTesting.calls` is the ordered list of invoked command names, including `plugin:*` internals. Assert that the expected command is present; never require an exact array.
- At 980px and wider the dashboard previews the first match. Clicking the selected row closes its inspector. Below 980px, select a row to enter details and choose **All sandboxes** to return.
- Clipboard actions use the browser clipboard. Grant `clipboard-read` and `clipboard-write` on the context or treat a denied copy as the app's error path.
- Do not start a second server from inside the callback. `withSandy` owns the instance it opened and cleans it up in `finally`.

## Proof and skip reporting

- Capture both the action and the resulting state with `capture("before")` / `capture("after")`. The helper writes the PNGs and `report.json` into a `sandy-proof-*` temp directory and prints the path.
- Set `report.action` and `report.expected`; merge extra facts such as `report.aria = await page.locator("#root").ariaSnapshot()`.
- Pair visible state with the command that produced it: `report.calls` is collected after the drive, and `page.evaluate(() => window.sandyTesting.calls)` can be asserted mid-journey.
- For a mutation, prove the result through a second user-facing view or a later read, not only the toast. For example, confirm a stopped row, a new template row, or a reloaded secret list.
- Record the feature ID and entry point used with every artifact.
- Report an unreachable path with the attempted Playwright command and the unmet precondition. Do not report a skipped entry point as verified through a different path.
- Testing mode proves the UI's command contract and rendering. It does not prove the real `sbx` CLI, native terminal, Docker OAuth, filesystem writes, or a signed update; those need the packaged app on a disposable profile.

## Feature entry contract

Each feature file starts with an H1 title and one paragraph describing the user-visible behavior. It then uses exactly four H2 sections in this order.

1. `Sub-features` lists short IDs with one line for each behavior.
2. `How to get to it (user POV)` lists every user entry point.
3. `Driving it with Playwright` starts with `Preconditions:` and uses labeled bullets that pair each user action with an exact Playwright command and observable result.
4. `Gotchas` lists traps that can waste or invalidate a verification run.

Keep implementation details out of the map. Name only user paths, stable roles and labels, required fixture state, commands, and observable proof.

## Features

- [Setup](./setup.md) covers first-run install, sign-in, the one-time clipboard image-paste tip, finish routing, and the dashboard banner round trip.
- [Dashboard](./dashboard.md) covers the sandbox list, lifecycle actions, removal, search, refresh failures, and empty/error states.
- [Create](./create.md) covers kit discovery, agent and mixin selection, project details, save, save-and-launch, and edit mode.
- [Connect](./connect.md) covers the remembered open method, direct VS Code launch, native terminal, OpenCode Desktop instructions, connection information and dialog close rules.
- [Desktop](./desktop.md) covers the in-app explorer, image previews, text editing, transfers, terminal, agent chat and published ports.
- [Templates](./templates.md) covers browsing, launching (new and resume), editing, deleting, warnings, and list errors.
- [MCP servers](./mcp.md) covers the catalog, saved server list, custom web/package/local setup, sign-in, use and stop, removal, refresh failures, and empty states.
- [Settings](./settings.md) covers kit providers, secrets, sandbox settings, the diagnostic log, and setup-check notices.
- [Updates](./updates.md) covers the rail shortcut, the update offer, sanitized release notes, download/install/restart, and check failures.
