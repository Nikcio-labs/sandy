# Connect

Connect takes a running sandbox and helps the user work inside it: open Sandy Desktop, launch VS Code or the computer's native terminal directly, or show OpenCode Desktop SSH instructions. The OpenCode dialog names the sandbox and shows the managed SSH host and copyable command.

## Sub-features

- `connect-open` — the row's **Open** and the inspector's single selected-method label remember the last method, initially Sandy Desktop, with matching logos in the chooser and inspector.
- `connect-desktop` — **Sandy Desktop** opens the in-app workspace.
- `connect-terminal` — **Terminal** launches the native terminal directly and reports success or failure on the dashboard.
- `connect-editors` — VS Code launches directly in a new window at the guest workspace; OpenCode Desktop instructions use the `<name>.sbx` SSH host.
- `connect-info` — OpenCode connection information loads on open; a read failure shows an error and keeps the host fallback.
- `connect-guards` — the primary action is unavailable when the sandbox is not running or an operation is in flight.
- `connect-close` — **Done**, the close button, Escape, and a backdrop click close the OpenCode dialog.

## How to get to it (user POV)

- Dashboard → a running row's **Open** button or **Open options for web** chevron.
- Dashboard → inspector → the selected-method primary button (initially **Sandy Desktop**) or **Open sandbox options** chevron.
- A stopped sandbox's primary action is **Start** instead; the OpenCode dialog is not opened.

## Driving it with Playwright

Preconditions:

- Run inside `withSandy("ready", async ({ page, capture, report }) => { ... })`; the doctor gates, and `web` is running and selected.
- Start with a fresh browser context. Reloading retains the selected method. `open_vscode`, `open_terminal` and `connection_info` are fixture commands.

- **Open Sandy Desktop.** Click `await button("Open web").click()` on first use, or use either chevron then `await button("Sandy Desktop").click()`. The inspector then shows **Sandy Desktop** with the Sandy logo as its single label. Follow the [Desktop journey](desktop.md).
- **Open Terminal.** Open `await button("Open options for web").click()` or `await button("Open sandbox options").click()`, then `await button("Terminal").click()`. No dialog opens; the row's primary action remains **Open web** and the inspector now shows **Terminal**. Wait for `Opened a terminal for web.`; calls contain `open_terminal`. On failure, wait for the dashboard's `Couldn’t open a terminal for web:` notification and retry from the primary action.
- **Launch VS Code.** From the dashboard click `await button("Open sandbox options").click()` then `await button("VS Code").click()`. Assert `open_vscode` and no dialog. The inspector now shows **VS Code** with its logo as its single label. `await page.reload()` retains it. Click `await button("Open web").click()` and verify `open_vscode` again.
- **Open OpenCode Desktop.** Open `await button("Open options for web").click()` or `await button("Open sandbox options").click()`, then choose **OpenCode Desktop**. The dialog heading is `Connect to web with OpenCode Desktop`; the steps name **Settings → Server → Add SSH Server** and the host `web.sbx`, and **SSH connection details** starts expanded with `ssh web.sbx`.
- **Copy the SSH command.** Grant clipboard permissions first: `await context.grantPermissions(["clipboard-read", "clipboard-write"])`. Click `Copy SSH command`: `await page.getByRole("button", { name: "Copy SSH command" }).click()`. Wait for `SSH command copied.` and read `await page.evaluate(() => navigator.clipboard.readText())`; it is `ssh web.sbx`.
- **Connection-info failure.** Set `await page.evaluate(() => window.sandyTesting.setOverrides({connection_info:{error:"ssh config unavailable"}}))` and open OpenCode Desktop. Assert the expanded alert `Couldn’t read SSH connection information.` and fallback host `web.sbx`. Restore `setOverrides({})`, then `await page.getByRole("button", {name:"Try again"}).click()` and verify the SSH command; focus stays inside the open dialog while retrying and after recovery.
- **Close.** Choose **Done**: `await page.getByRole("button", { name: "Done" }).click()`. The dialog closes and the dashboard remains selected on `web`.
- **Proof.** Use `capture("terminal-opened")`, set `report.action` and `report.expected`, and attach `report.aria = await page.locator("dialog").ariaSnapshot()` for the OpenCode dialog. `report.calls` must contain `open_terminal`, `open_vscode`, and `connection_info` across the journeys.

## Gotchas

- A stopped sandbox has no **Open** action; the row and inspector offer **Start** instead. The OpenCode dialog's non-running banner is only reachable if the fixture state changes under an already-open dialog, so do not claim it from the stopped `experiments` row.
- The mock `open_terminal` and `open_vscode` calls have no native effect; the dashboard notification and command names in `calls` are the available proof. Native checks must verify VS Code opens a new window at the sandbox's guest workspace, which may differ from the host path.
- `connection_info` is read when the OpenCode dialog mounts. A failed read keeps the `web.sbx` fallback host.
- Clipboard reads depend on browser permissions and focus. A denied copy exercises the app's `Couldn’t copy:` error path instead; do not report it as success.
- The OpenCode dialog has no in-dialog terminal action or method switch; selection happens directly in the chevron menu. Direct launch actions stay focusable with `aria-disabled="true"` while pending rather than using native `disabled`.
