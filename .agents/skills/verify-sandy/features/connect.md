# Connect

Connect takes a running sandbox and helps the user work inside it: open a shell in the computer's native terminal, or connect an editor over SSH. The dialog names the sandbox and shows the managed SSH host and copyable command.

## Sub-features

- `connect-open` — **Open** and **Open sandbox** remember the last method, initially Sandy Desktop.
- `connect-desktop` — **Sandy Desktop** opens the in-app workspace.
- `connect-terminal` — **Open Terminal** launches the native terminal and reports success or failure in the dialog.
- `connect-editors` — VS Code launches directly; OpenCode Desktop instructions use the `<name>.sbx` SSH host.
- `connect-info` — connection information loads on open; a read failure shows an error and keeps the editor fallback host.
- `connect-guards` — the terminal action is disabled when the sandbox is not running or an operation is in flight.
- `connect-close` — **Done**, the close button, Escape, and a backdrop click close the dialog when nothing is running.

## How to get to it (user POV)

- Dashboard → a running row's **Open** button or **Open options for web** chevron.
- Dashboard → inspector → **Open sandbox** or **Open sandbox options** chevron.
- The dialog is not offered for a stopped sandbox; its primary action is **Start**.

## Driving it with Playwright

Preconditions:

- Run inside `withSandy("ready", async ({ page, capture, report }) => { ... })`; the doctor gates, and `web` is running and selected.
- Start with a fresh browser context. Reloading retains the selected method. `open_vscode`, `open_terminal` and `connection_info` are fixture commands.

- **Open the terminal dialog.** Use `const button = name => page.getByRole("button", {name, exact:true})`. Click `await button("Open options for web").click()` or `await button("Open sandbox options").click()` then `await button("Terminal").click()`. Assert `page.getByRole("dialog", { name: "Open web" })` and only **Terminal** and **OpenCode Desktop** in the `Connection method` group. `await page.getByText("SSH connection details").click()` reveals `ssh web.sbx`.
- **Open Sandy Desktop.** Click `await button("Open web").click()` on first use, or use either chevron then `await button("Sandy Desktop").click()`. Follow the [Desktop journey](desktop.md).
- **Open Terminal.** Click `Open Terminal`: `await page.getByRole("button", { name: "Open Terminal", exact: true }).click()`. Wait for the status `Opened your computer’s terminal for web.`; calls contain `open_terminal`. The dialog stays open because the terminal is a separate window. Focus **Open Terminal** with the keyboard, press Enter, and assert focus stays on it (inside the open dialog) while `Opening terminal…` shows and after the success or failure settles.
- **Launch VS Code.** From the dashboard click `await button("Open sandbox options").click()` then `await button("VS Code").click()`. Assert `open_vscode` and no dialog. `await page.reload()` retains **Open sandbox VS Code**. Click `await button("Open web").click()` and verify `open_vscode` again.
- **Switch to OpenCode Desktop.** Click **OpenCode Desktop** in the same group. The heading becomes `Connect with OpenCode Desktop`; the steps name **Settings → Server → Add SSH Server** and the host `web.sbx`.
- **Copy the SSH command.** Grant clipboard permissions first: `await context.grantPermissions(["clipboard-read", "clipboard-write"])`. Click `Copy SSH command`: `await page.getByRole("button", { name: "Copy SSH command" }).click()`. Wait for `SSH command copied.` and read `await page.evaluate(() => navigator.clipboard.readText())`; it is `ssh web.sbx`.
- **Connection-info failure.** Set `await page.evaluate(() => window.sandyTesting.setOverrides({connection_info:{error:"ssh config unavailable"}}))` and open the dialog. Assert the expanded alert `Couldn’t read SSH connection information.` and fallback editor host `web.sbx`. Restore `setOverrides({})`, then `await page.getByRole("button", {name:"Try again"}).click()` and verify the SSH command in the editor; focus stays inside the open dialog while retrying and after recovery.
- **Close.** Choose **Done**: `await page.getByRole("button", { name: "Done" }).click()`. The dialog closes and the dashboard remains selected on `web`.
- **Proof.** Use `capture("terminal-opened")`, set `report.action` and `report.expected`, and attach `report.aria = await page.locator("dialog").ariaSnapshot()`. `report.calls` must contain `connection_info` and `open_terminal` for the terminal journey.

## Gotchas

- A stopped sandbox has no **Open** action; the row and inspector offer **Start** instead. The dialog's non-running banner is only reachable if the fixture state changes under an already-open dialog, so do not claim it from the stopped `experiments` row.
- The mock `open_terminal` has no native effect; the in-dialog success line and `open_terminal` in `calls` are the available proof.
- `connection_info` is read when the dialog mounts. A failed read does not stop the terminal method or the editor host fallback.
- Clipboard reads depend on browser permissions and focus. A denied copy exercises the app's `Couldn’t copy:` error path instead; do not report it as success.
- Closing is blocked while **Open Terminal** is in flight; wait for its status line before pressing **Done**. The busy dialog controls stay focusable with `aria-disabled="true"` rather than native `disabled`.
