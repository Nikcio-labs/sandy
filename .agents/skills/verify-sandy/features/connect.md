# Connect

Connect takes a running sandbox and helps the user work inside it: open a shell in the computer's native terminal, or connect an editor over SSH. The dialog names the sandbox and shows the managed SSH host and copyable command.

## Sub-features

- `connect-open` — a running sandbox's **Open** row action and **Open sandbox** inspector action open the dialog.
- `connect-terminal` — **Open Terminal** launches the native terminal and reports success or failure in the dialog.
- `connect-editors` — OpenCode Desktop and VS Code instructions use the `<name>.sbx` SSH host.
- `connect-info` — connection information loads on open; a read failure expands the error with a retry and keeps the editor fallback host; retrying keeps **SSH connection details** open and focus inside the dialog.
- `connect-guards` — the terminal action is disabled when the sandbox is not running or an operation is in flight.
- `connect-close` — **Done**, the close button, Escape, and a backdrop click close the dialog when nothing is running.

## How to get to it (user POV)

- Dashboard → a running row's **Open** button.
- Dashboard → inspector → **Open sandbox**.
- The dialog is not offered for a stopped sandbox; its primary action is **Start**.

## Driving it with Playwright

Preconditions:

- Run inside `withSandy("ready", async ({ page, capture, report }) => { ... })`; the doctor gates, and `web` is running and selected.
- Every journey starts from a fresh reload; `open_terminal` and `connection_info` are fixture commands, not native calls.

- **Open the terminal dialog.** Click `await page.getByRole("button", { name: "Open web", exact: true }).click()` or use **Open sandbox** in the inspector. Assert `page.getByRole("dialog", { name: "Open web" })`, the `Connection method` group, and the default **Terminal** section. `await page.getByText("SSH connection details").click()` reveals `ssh web.sbx`. Choosing an editor expands it automatically.
- **Open Terminal.** Click `Open Terminal`: `await page.getByRole("button", { name: "Open Terminal", exact: true }).click()`. Wait for the status `Opened your computer’s terminal for web.`; calls contain `open_terminal`. The dialog stays open because the terminal is a separate window. Focus **Open Terminal** with the keyboard, press Enter, and assert focus stays on it (inside the open dialog) while `Opening terminal…` shows and after the success or failure settles.
- **Switch to VS Code.** In the `Connection method` group, click **VS Code**: `await page.getByRole("group", { name: "Connection method" }).getByRole("button", { name: "VS Code" }).click()`. The heading becomes `Connect with VS Code`; the ordered steps include the host `web.sbx` and **Connect to Host…**.
- **Switch to OpenCode Desktop.** Click **OpenCode Desktop** in the same group. The heading becomes `Connect with OpenCode Desktop`; the steps name **Settings → Server → Add SSH Server** and the host `web.sbx`.
- **Copy the SSH command.** Grant clipboard permissions first: `await context.grantPermissions(["clipboard-read", "clipboard-write"])`. Click `Copy SSH command`: `await page.getByRole("button", { name: "Copy SSH command" }).click()`. Wait for `SSH command copied.` and read `await page.evaluate(() => navigator.clipboard.readText())`; it is `ssh web.sbx`.
- **Connection-info failure.** Set `await page.evaluate(() => window.sandyTesting.setOverrides({connection_info:{error:"ssh config unavailable"}}))` and open the dialog. Assert the expanded alert `Couldn’t read SSH connection information.` and fallback editor host `web.sbx`. Restore `setOverrides({})`, then `await page.getByRole("button", {name:"Try again"}).click()` and verify **SSH connection details** stays open with the loading/status and `ssh web.sbx` visible and focus inside the dialog rather than on `BODY`; focus stays inside the open dialog while retrying and after recovery. For the pending path, set `connection_info:{pending:true}` before clicking **Try again** from the error and verify the open panel shows `Reading connection information…` with focus on the details summary.
- **Close.** Choose **Done**: `await page.getByRole("button", { name: "Done" }).click()`. The dialog closes and the dashboard remains selected on `web`.
- **Proof.** Use `capture("terminal-opened")`, set `report.action` and `report.expected`, and attach `report.aria = await page.locator("dialog").ariaSnapshot()`. `report.calls` must contain `connection_info` and `open_terminal` for the terminal journey.

## Gotchas

- A stopped sandbox has no **Open** action; the row and inspector offer **Start** instead. The dialog's non-running banner is only reachable if the fixture state changes under an already-open dialog, so do not claim it from the stopped `experiments` row.
- The mock `open_terminal` has no native effect; the in-dialog success line and `open_terminal` in `calls` are the available proof.
- `connection_info` is read when the dialog mounts. A failed read does not stop the terminal method or the editor host fallback. The initial Terminal load starts with **SSH connection details** collapsed; only editors and read failures open it by default, while a retry from a failure keeps it open through loading and the result.
- Clipboard reads depend on browser permissions and focus. A denied copy exercises the app's `Couldn’t copy:` error path instead; do not report it as success.
- Closing is blocked while **Open Terminal** is in flight; wait for its status line before pressing **Done**. The busy dialog controls stay focusable with `aria-disabled="true"` rather than native `disabled`.
