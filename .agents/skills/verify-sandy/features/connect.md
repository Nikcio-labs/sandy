# Connect

Connect takes a running sandbox and helps the user work inside it: launch the computer's native terminal directly, launch VS Code directly over Remote – SSH, or show OpenCode Desktop SSH instructions. The OpenCode dialog names the sandbox and shows the managed SSH host and copyable command.

## Sub-features

- `connect-open` — the row's **Open** and the inspector's single selected-method label remember the last method, initially **Terminal**, with matching icons in the chooser and inspector.
- `connect-terminal` — **Terminal** launches the native terminal directly and reports success or failure as a dashboard notification.
- `connect-editors` — **VS Code** launches directly in a new window at the guest workspace; **OpenCode Desktop** instructions use the `<name>.sbx` SSH host.
- `connect-info` — OpenCode connection information loads on open; a read failure shows an error and keeps the host fallback.
- `connect-guards` — the primary action is unavailable when the sandbox is not running or an operation is in flight.
- `connect-close` — **Done**, the close button, Escape, and a backdrop click close the OpenCode dialog.

## How to get to it (user POV)

- Dashboard → a running row's **Open** button or **Open options for web** chevron.
- Dashboard → inspector → the selected-method primary button (initially **Terminal**) or **Open sandbox options** chevron.
- A stopped sandbox's primary action is **Start** instead; the OpenCode dialog is not opened.

## Driving it with Playwright

Preconditions:

- Run inside `withSandy("ready", async ({ page, capture, report }) => { ... })`; the doctor gates, and `web` is running and selected.
- Start with a fresh browser context. Reloading retains the selected method. `open_vscode`, `open_terminal`, and `connection_info` are fixture commands.

- **Open options menu.** Click `await page.getByRole("button", { name: "Open options for web" }).click()`. Assert the menu group `Open with` offers **Terminal**, **VS Code**, and **OpenCode Desktop**. Arrow keys cycle options and Escape returns focus to the chevron.
- **Launch Terminal directly.** Click `Terminal` in the menu (or press **Open web** when Terminal is selected). Wait for the toast `Opened a terminal for web.`; `calls` contain `open_terminal`, and no dialog opens.
- **Launch VS Code directly.** Open the options menu and click `VS Code`. Wait for the toast `Requested VS Code for web.`; `calls` contain `open_vscode` and no dialog opens. The inspector primary button now reads **VS Code**. Reload the page and verify the inspector still shows **VS Code** and pressing **Open web** invokes `open_vscode` again.
- **OpenCode Desktop dialog.** Open the options menu and click **OpenCode Desktop**. Assert `page.getByRole("dialog", { name: /OpenCode Desktop/ })`, the steps naming **Settings → Server → Add SSH Server** and host `web.sbx`, and expanded `SSH connection details` revealing `ssh web.sbx`.
- **Copy the SSH command.** Grant clipboard permissions first: `await context.grantPermissions(["clipboard-read", "clipboard-write"])`. Click `Copy SSH command`: `await page.getByRole("button", { name: "Copy SSH command" }).click()`. Wait for `SSH command copied.` and read `await page.evaluate(() => navigator.clipboard.readText())`; it is `ssh web.sbx`.
- **Connection-info failure.** Set `await page.evaluate(() => window.sandyTesting.setOverrides({connection_info:{error:"ssh config unavailable"}}))` and open the OpenCode Desktop dialog. Assert the expanded alert `Couldn’t read SSH connection information.` and fallback host `web.sbx`. Restore `setOverrides({})`, then click **Try again** and verify `ssh web.sbx` loads with focus kept inside the dialog.
- **Close.** Choose **Done**: `await page.getByRole("button", { name: "Done" }).click()`. The dialog closes and the dashboard remains selected on `web`.
- **Proof.** Use `capture("open-options-vscode")`, set `report.action` and `report.expected`, and attach `report.aria`. `report.calls` must contain `open_terminal`, `open_vscode`, and `connection_info` for their respective journeys.

## Gotchas

- A stopped sandbox has no **Open** action or options chevron; the row and inspector offer **Start** instead.
- The mock `open_terminal` and `open_vscode` have no native effect; the dashboard toast and `calls` entries are the available proof.
- `sandy.openMethod` persists in `localStorage`; clear it between runs when testing the default **Terminal** state.
- `connection_info` is read when the OpenCode Desktop dialog mounts. A failed read does not block the fallback host instructions.
- Clipboard reads depend on browser permissions and focus. A denied copy exercises the app's `Couldn’t copy:` error path instead; do not report it as success.
