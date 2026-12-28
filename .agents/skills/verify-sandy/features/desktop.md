# Desktop

Work in a running sandbox inside the main window, with a file explorer and separate Terminal, Chat and Ports tabs.

## Sub-features

- `desktop-files` — browse, preview images, edit text, upload and download regular files.
- `desktop-sessions` — use separate interactive sessions and disconnect.
- `desktop-ports` — publish and unpublish a local port.

## How to get to it (user POV)

- Dashboard → **Open web** or inspector → the selected-method button, initially **Sandy Desktop**. If another method is selected, use either chevron → **Sandy Desktop**.
- With a desktop open, use **Desktop · web** in the rail to return.

## Driving it with Playwright

Preconditions: use `withSandy("ready", ...)` and `const button = name => page.getByRole("button", { name, exact: true })`. Run from each entry point.

- **Open.** `await button("Open web").click()` or `await button("Sandy Desktop").click()` (the inspector's single-label primary action when Sandy Desktop is selected). Expect `Chat · claude`, focus on `page.getByLabel("Chat input")`, no dialog, `desktop_session`, `desktop_read` and `desktop_directory`.
- **Image.** `await button("logo.svg").click()` shows `page.getByRole("img", {name:"logo.svg"})` with a positive natural width.
- **Editing.** `await button("README.md").click()` then `await page.getByLabel("File contents").fill("draft")`. Click `await button("Settings").click()` then `await button("Desktop · web").click()` and assert the draft remains. `await button("Disconnect").click()` asks to save or discard. `await page.getByLabel("File contents").press("Control+s")` shows **Saved** and calls `desktop_save`. Disconnect and reopen the same file to confirm the new contents.
- **Files.** `await button("src").click()` and `await button("app.ts").click()` show `Hello Sandy` via `desktop_preview`. `await button("Download app.ts").click()` shows `Download complete.` and `desktop_download`. `await button("Upload files").click()` calls `desktop_upload`; `await button("Refresh folder").click()` then `await button("upload.txt").click()` shows `Uploaded from this computer.`. `await button("Parent folder").click()` returns to `README.md`.
- **Sessions.** `await button("Terminal").click()` then `await page.keyboard.type("pwd")`. Click `await button("Chat").click()` and wait for `Chat · claude`. Type `await page.keyboard.type("hello")`. Return to Terminal, check `pwd` remains and `desktop_control` was called. Press Escape and verify the desktop stays open. With a console focused press Tab and Shift+Tab and assert focus remains in the console's input (the keys are forwarded to the remote program). Press F6 and assert focus moves to the selected desktop tab.
- **Ports.** `await button("Ports").click()` then `await page.getByLabel("Sandbox port").fill("8080")` and `await button("Publish").click()`. `await button("Refresh ports").click()` shows `127.0.0.1:8080 → 8080/tcp` in the report via `desktop_ports`. `await button("Unpublish").click()` restores `No published ports.`.
- **Leave.** `await button("Disconnect").click()` returns to the dashboard.

## Gotchas

- Testing mode echoes terminal input and simulates uploads, downloads and ports; it cannot prove full-screen TUI behavior, real terminal capability replies or Ctrl+C handling. OS drops, file pickers, SSH, actual agent replies and service availability need native verification with a disposable SSH target and full-screen program.
- **Preview** appears only after choosing a file. An unavailable folder reports an error alongside the previous listing. Wait for the session label before typing.
