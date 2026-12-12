# Dashboard

The dashboard is the home page: every local sandbox the CLI reports, with its state, a detail inspector, and controls to open, start, stop, restart, or remove it. It also shows search, setup, empty, refresh-failure, and load-error states.

## Sub-features

- `dashboard-list` — rows show name, agent, workspace, and state; the header and rail badge count the list.
- `dashboard-select` — the first row is selected automatically; selecting another row opens its inspector.
- `dashboard-lifecycle` — **Start**, **Stop**, and **Restart** change the CLI row state and announce a toast; only the pressed button spins.
- `dashboard-mcp` — the inspector shows the sandbox's MCP mode and attached servers; **Add server** opens a lazy picker of host registrations, and **Unload** detaches one. A stopped sandbox still reads that state but hides both mutations.
- `dashboard-remove` — **Remove** is offered only for a non-running sandbox and requires confirmation.
- `dashboard-search` — search matches name, agent, and workspace, with a count and **Clear search**.
- `dashboard-refresh` — manual refresh and the five-second/focus poll share a read; a failed refresh keeps the last rows.
- `dashboard-empty` — an empty list explains what to create.
- `dashboard-error` — a failed first load shows the list error with **Try again**.
- `dashboard-setup-banner` — an incomplete setup shows the banner without hiding existing rows.

## How to get to it (user POV)

- Open `/?testing=ready` (main window, `web` running and `experiments` stopped).
- Choose **Sandboxes** in the rail from Templates or Settings.
- Open `/?testing=empty` for the empty state, or `/?testing=error` for a failed list.
- Open `/?testing=login&window=main` or `/?testing=setup&window=main` for the setup banner.

## Driving it with Playwright

Preconditions:

- Run inside `withSandy("ready", async ({ page, capture, report }) => { ... })`; the doctor gates on `web` running and `experiments` stopped.
- The first row (`web`) is selected and the complementary `Sandbox details` surface is open.
- The `web` fixture reports a dynamic MCP gateway with `notion` attached; `linear` and `filesystem` are registered but not attached.
- Every action starts from a fresh preset reload; a reload discards prior stops and removals.

- **Stop web (canonical proof).** The inspector is already open for `web`; click its Stop button: `await page.locator(".inspector").getByRole("button", { name: "Stop", exact: true }).click()`. Wait for the success toast `Stopped web.`, the row and inspector state `Stopped`, **Stop** disabled, and **Start sandbox** enabled. `window.sandyTesting.calls` contains `stop_sandbox`.
- **Start experiments.** Select the stopped row: `await page.getByRole("button", { name: /^experiments\b/ }).click()`. The inspector shows `Start sandbox`; click it: `await page.locator(".inspector").getByRole("button", { name: "Start sandbox", exact: true }).click()`. Wait for the toast `Started experiments.` and state `Running`; calls contain `start_sandbox`.
- **Restart web.** With `web` selected, click **Restart**: `await page.locator(".inspector").getByRole("button", { name: "Restart", exact: true }).click()`. Wait for `Restarted web.` and state `Running`; calls contain `restart_sandbox`.
- **Inspect and change MCP servers.** With `web` selected, the `.insmcp` section shows the badge `Dynamic`, `notion` with an **Unload notion** button, and an **Add server** button. Click **Add server**: `await page.locator(".insmcp").getByRole("button", { name: "Add server", exact: true }).click()`. The dialog `Add MCP server to web` loads the host registrations only now and offers `linear` and `filesystem` but not `notion`. Click **Add linear to web**: `await page.getByRole("dialog").getByRole("button", { name: "Add linear to web" }).click()`. The dialog closes, the toast reads `Loaded linear into web.`, and `.insmcp` lists `linear`. Click **Unload notion**: `await page.locator(".insmcp").getByRole("button", { name: "Unload notion", exact: true }).click()`. Wait for `Unloaded notion from web.` and for `notion` to disappear from the attached list. Calls contain `inspect_sandbox_mcp`, `mcp_servers`, `load_mcp_server`, and `unload_mcp_server`.
- **Stopped sandbox MCP controls.** From a fresh `ready` reload, stop `web` as above. The `.insmcp` section still reports `Dynamic` and `notion`, but **Add server** and **Unload notion** are absent and the note starts `Start the sandbox to add or remove servers.` A reload restarts `web`.
- **Remove experiments.** Start from a fresh `ready` reload, select `experiments`, and choose **Remove**. The dialog heading is `Remove experiments?`; click **Remove sandbox**: `await page.getByRole("dialog").getByRole("button", { name: "Remove sandbox" }).click()`. The dialog closes, the row disappears, and calls contain `remove_sandbox`.
- **Search.** Fill the search field: `await page.getByRole("searchbox", { name: "Search sandboxes" }).fill("opencode")`. One row remains and the status reads `Showing 1 of 2 sandboxes`. Clear the field with `.fill("")`; both rows return. Fill `missing` instead to see `No matching sandboxes` with **Clear search**; that button appears only when there are no matches.
- **Empty state.** Open `/?testing=empty`. Assert the heading `Room for your next project` and no `.row`. Both the page header and empty panel offer **Create sandbox**.
- **Load error.** Open `/?testing=error`. Assert the alert `Couldn’t refresh your sandboxes.` containing `Could not reach the sandbox daemon.`, the subtitle `Unable to load sandboxes`, and no rows. **Try again** is present.
- **Stale rows after a failed refresh.** In a ready instance, run `await page.evaluate(() => window.sandyTesting.setOverrides({ sandboxes: { error: "offline" } }))`, then click **Refresh sandboxes**. Both rows stay visible with the refresh alert above them. Restore with `setOverrides({})`; refresh again and the alert clears.
- **Setup banner.** In a `withSandy("login", ...)` callback, switch to the main window with `await page.goto(page.url() + "&window=main")`. The `Your sandboxes` heading and the `Finish setting up Sandy to create sandboxes.` banner are visible, with `web` still listed. Click **Finish setup**; the same tab swaps to the setup window and calls contain `open_setup_window`. The return journey is in [Setup](./setup.md).
- **Proof.** Use `capture("dashboard-stopped")` after the stop/start action, set `report.action` and `report.expected`, and attach `report.aria = await page.locator("#root").ariaSnapshot()`. `report.calls` in the helper's `report.json` carries the observed commands. For the canonical proof, `node .agents/skills/verify-sandy/verify.mjs` writes the before/after screenshots and report.

## Gotchas

- The first row is selected on load. Clicking the already-selected row's `.rowselect` closes the inspector; the inspector's own buttons are the simplest path for `web`.
- Lifecycle commands take about 350 ms in the mock. Wait for the toast or the state pill, never a fixed sleep.
- The inspector `Stop` and `Restart` buttons are disabled unless the row is running. **Remove** is only offered when it is not running.
- The MCP section reads `web` even while it is stopped, so `Dynamic` and `notion` remain visible; only **Add server** and each **Unload** button disappear. Do not expect a stopped sandbox to look empty.
- The add picker fetches host registrations when it opens, not with the inspector. Its rows are labelled `Add <server> to <sandbox>`; already attached servers are omitted.
- Load and unload announce their own success toasts. They do not add a second persistent status to the inspector, and a failed action leaves the dialog or section usable for retry.
- The toast stays until dismissed or replaced; do not assume it auto-hides.
- `calls` contains plugin names as well as Sandy commands. Assert membership, not an exact array, and expect `sandboxes` again after a lifecycle action.
- Refresh failure is not the same as a first-load failure: a refresh failure keeps the previous rows and offers retry above them.
- A reload restores `web` running and `experiments` stopped; never carry a stopped fixture into a later journey without saying so.
- Search matches name, agent and workspace. The display label "No host workspace" isn't part of the searchable workspace path.
