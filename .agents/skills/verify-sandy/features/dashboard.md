# Dashboard

The dashboard is the home page: every local sandbox the CLI reports, with its state, a detail inspector, and controls to open, start, stop, restart, or remove it. It also shows search, setup, empty, refresh-failure, and load-error states.

## Sub-features

- `dashboard-mcp` — see attached servers even when stopped; add or stop using them while running.

- `dashboard-list` — rows show name, agent, workspace, and state; the header and rail badge count the list. A long name stays on one line in the row and the inspector heading, with the full name on hover.
- `dashboard-workspaces` — the inspector lists each host workspace on its own line under **Workspace**, or **Workspaces** when there are several.
- `dashboard-select` — the first row is selected automatically; selecting another row opens its inspector at the top, even if the previous sandbox was scrolled down.
- `dashboard-lifecycle` — **Start**, **Stop**, and **Restart** change the CLI row state and announce a toast; only the pressed button spins. Toasts wrap long unbroken names and errors inside the bottom-right region, keeping the dismiss control visible.
- `dashboard-remove` — **Remove** is offered only for a non-running sandbox and requires confirmation; success announces `Removed <name>.`, removes the row immediately, refreshes the list, and moves focus to a surviving row or the search field.
- `dashboard-search` — search matches name, agent, and workspace, with a count and **Clear search**.
- `dashboard-refresh` — manual refresh, window focus, and the five-second poll share a read; a failed refresh keeps the last rows in place, reports in the status strip, and pauses the poll until a successful read.
- `dashboard-empty` — an empty list explains what to create.
- `dashboard-error` — a failed first load shows the list error with **Try again** in the status strip, without moving the board.
- `dashboard-daemon-restart` — an `sbx` upgrade that left the old daemon running shows a restart error with **Restart service** and no misleading empty list.
- `dashboard-setup-banner` — an incomplete setup shows the banner without hiding existing rows.

## How to get to it (user POV)

- Sandbox details → **MCP servers** → **Add server**, **Refresh servers**, or **Stop using**.

- Open `/?testing=ready` (main window, `web` running and `experiments` stopped).
- Choose **Sandboxes** in the rail from Templates or Settings.
- Open `/?testing=empty` for the empty state, `/?testing=error` for a failed list, or `/?testing=restart` for the daemon-restart error.
- Open `/?testing=login&window=main` or `/?testing=setup&window=main` for the setup banner.

## Driving it with Playwright

Preconditions:

- Run inside `withSandy("ready", async ({ page, capture, report }) => { ... })`; the doctor gates on `web` running and `experiments` stopped.
- At the default size, the first row (`web`) is selected and the complementary `Sandbox details` surface is open.
- At desktop width the inspector shows a sunrise for a running sandbox; stopping it lowers the sun. With reduced motion the sun changes position immediately. Below 980px the inspector stacks under the list without the illustration.
- Every action starts from a fresh preset reload; a reload discards prior stops and removals.

- **MCP servers.** On `web` click `await page.getByRole("button", { name: "Add server" }).click()`. Escape closes just the picker. Reopen, click `await page.getByRole("button", { name: /^filesystem\b.*Add to web$/ }).click()` and wait for **Stop using filesystem**. Click **Stop using notion** and refresh. Only `filesystem` remains. Calls include `load_mcp_server`, `unload_mcp_server` and `inspect_sandbox_mcp`. Stop `web`: `filesystem` remains visible, without add or detach actions.
- **Stop web (canonical proof).** The inspector is already open for `web`; click its Stop button: `await page.locator(".inspector").getByRole("button", { name: "Stop", exact: true }).click()`. Wait for the success toast `Stopped web.`, the row and inspector state `Stopped`, **Stop** gone, and **Start sandbox** enabled. `window.sandyTesting.calls` contains `stop_sandbox`.
- **Compact details and filters.** Use `await page.setViewportSize({width:600,height:480})` then `await page.getByRole("button", {name:/^Stopped 1/}).click()`. Only `experiments` remains. Select it with `await page.getByRole("button", {name:/^experiments\b/}).click()`. The details replace the list. `await page.keyboard.press("Escape")` returns focus to that row. Start from the inspector, choose **All sandboxes** and check **Clear filters** restores both rows.
- **Inspector scroll.** At 1280×480, scroll the `web` inspector to the bottom and select `experiments`: the inspector resets to `scrollTop=0` and the `experiments` heading and avatar are visible. A refresh or action on the same sandbox keeps the current `scrollTop`.
- **Keyboard focus through an action.** At 600×480 open `web`'s details with keyboard Enter on its row, Tab to **Stop**, press Enter, wait for `Stopped web.` and **Start sandbox**; assert `document.activeElement` is **Start sandbox** (not `BODY` or **Remove**) and Escape still returns to the `web` row. At desktop width focus **Restart** and press Enter; focus stays on **Restart** while it runs and after `Restarted web.` settles. Focus **Refresh sandboxes**, trigger it, and assert focus stays on it after the read resolves.
- **Start experiments.** Select the stopped row: `await page.getByRole("button", { name: /^experiments\b/ }).click()`. The inspector shows `Start sandbox`; click it: `await page.locator(".inspector").getByRole("button", { name: "Start sandbox", exact: true }).click()`. Wait for the toast `Started experiments.` and state `Running`; calls contain `start_sandbox`.
- **Restart web.** With `web` selected, click **Restart**: `await page.locator(".inspector").getByRole("button", { name: "Restart", exact: true }).click()`. Wait for `Restarted web.` and state `Running`; calls contain `restart_sandbox`.
- **Remove experiments.** Start from a fresh `ready` reload, select `experiments`, and choose **Remove**. The dialog heading is `Remove experiments?`; click **Remove sandbox**: `await page.getByRole("dialog").getByRole("button", { name: "Remove sandbox" }).click()`. Wait for the toast `Removed experiments.`: the dialog closes, the row disappears immediately and has no stale Start action, focus moves to the `web` row (or the search field when the list is empty), and calls contain `remove_sandbox` followed by a fresh `sandboxes` read.
- **Multiple workspaces.** In a ready instance, run `await page.evaluate(() => window.sandyTesting.setOverrides({ sandboxes: { result: [{ name: "web", state: "running", agent: "claude", workspaces: ["/home/user/projects/web", "/home/user/projects/docs"] }, { name: "experiments", state: "stopped", agent: "opencode", workspaces: [] }] } }))` and refresh. The inspector labels the field **Workspaces**, lists each path on its own line, and says `These folders are shared with your host`. Select `experiments` to see the singular **Workspace** label with `None (mountless)`.
- **Long names.** In a ready instance, run `await page.evaluate(() => window.sandyTesting.setOverrides({ sandboxes: { result: [{ name: "customer-support-evaluation-sandbox-with-a-very-long-descriptive-name", state: "running", agent: "claude", workspaces: ["/home/user/projects/web"] }] } }))` and click **Refresh sandboxes**. The row and the `Sandbox details` heading both end in an ellipsis, both expose the full name as their `title`, and the heading has the same one-line height as a short name. Resize to 600×480 with the row selected: the compact inspector truncates the same way instead of growing three lines.
- **Long toast content.** In a ready instance, resize to 600×480 and set a single running sandbox whose name is `sandbox_` plus 120 `a`s, with `stop_sandbox` overriding to `{ error: "the daemon refused to stop C:\\Users\\" + "b".repeat(100) + "\\daemon.sock" }`. Click **Refresh sandboxes**, select the row to open compact details, and click **Stop**. Wait for the error toast: `.toast` must have `x >= 0`, `right <= 600`, width at most `380`, and wrapped text inside the card; the **Dismiss notification** button stays inside the card and clicking it removes the toast. A normal `Stopped web.` toast stays compact on one line.
- **Search.** Fill the search field: `await page.getByRole("searchbox", { name: "Search sandboxes" }).fill("opencode")`. One row remains and the status reads `Showing 1 of 2 sandboxes`. Clear the field with `.fill("")`; both rows return. Fill `missing` instead to see `No matching sandboxes` with **Clear search**; that button appears only when there are no matches.
- **Empty state.** Open `/?testing=empty`. Assert the heading `Room for your next project`, no `.row` and one **Create sandbox** button in the empty panel.
- **Load error.** Open `/?testing=error`. Assert the polite status strip `Couldn’t load your sandboxes.` containing `Could not reach the sandbox daemon.`, the subtitle `Unable to load sandboxes`, and no rows. **Try again** is present and the board sits at the same top and width as the loading state.
- **Daemon restart error.** Open `/?testing=restart`. The dashboard shows the alert `Docker Sandboxes needs to restart.` with the warning that running sandboxes stop, and **Restart service**. The list shows no rows and no empty-state prompt. Click **Restart service**: `await page.getByRole("button", { name: "Restart service", exact: true }).click()`. The alert disappears, the rows return, and calls contain `restart_daemon`, another `check_setup`, and another `sandboxes`.
- **Stale rows after a failed refresh.** In a ready instance, run `await page.evaluate(() => window.sandyTesting.setOverrides({ sandboxes: { error: "offline" } }))`, then click **Refresh sandboxes**. Both rows stay visible and keep their positions; a `role="status"` strip above the board reads `Couldn’t refresh your sandboxes. Showing the last known list.` with the detail `offline` and **Try again**. Record `await page.locator(".board").boundingBox()` and the first row's box before and after; both must be within 1px. The automatic poll is paused while that error stands, so **Try again** stays enabled. Restore with `setOverrides({})`, click **Try again**, and the strip clears with the rows still in place, then the poll resumes.
- **Setup banner.** In a `withSandy("login", ...)` callback, switch to the main window with `await page.goto(page.url() + "&window=main")`. The `Your sandboxes` heading and the `Finish setting up Sandy to create sandboxes.` banner are visible, with `web` still listed. Click **Finish setup**; the same tab swaps to the setup window and calls contain `open_setup_window`. The return journey is in [Setup](./setup.md).
- **Proof.** Use `capture("dashboard-stopped")` after the stop/start action, set `report.action` and `report.expected`, and attach `report.aria = await page.locator("#root").ariaSnapshot()`. `report.calls` in the helper's `report.json` carries the observed commands. For the canonical proof, `node .agents/skills/verify-sandy/verify.mjs` writes the before/after screenshots and report.

## Gotchas

- On wide windows clicking an already-selected row closes the inspector. In compact windows use **All sandboxes**.
- Lifecycle commands take about 350 ms in the mock. Wait for the toast or the state pill, never a fixed sleep.
- In-flight dashboard controls use `aria-disabled="true"` instead of native `disabled` so keyboard focus stays on the pressed control. Assert `aria-disabled` while an action runs, and wait for it to clear before checking usability.
- The inspector offers `Stop` and `Restart` only while running, and **Remove** only while not running.
- The toast stays until dismissed or replaced; do not assume it auto-hides.
- `calls` contains plugin names as well as Sandy commands. Assert membership, not an exact array, and expect `sandboxes` again after a lifecycle action or removal.
- Refresh failure is not the same as a first-load failure: a refresh failure keeps the previous rows and offers retry in the fixed-height strip above the board, so nothing moves. While the error stands the five-second poll is paused, so the retry is the control that recovers; do not wait for a self-healing poll.
- A reload restores `web` running and `experiments` stopped; never carry a stopped fixture into a later journey without saying so.
- Search matches name, agent and any workspace path. The display label "No host workspace" isn't part of the searchable workspace path.
