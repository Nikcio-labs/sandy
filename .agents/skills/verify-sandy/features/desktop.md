# Desktop

Work in a running sandbox inside the main window, with a file explorer, multiple closeable file tabs, and separate Terminal, Chat and Ports tabs.

## Sub-features

- `desktop-files` — browse with auto-refresh, create files and folders, rename, delete with confirmation, inspect file/image/EXIF properties, preview images, isolated HTML, and rich Markdown (with Mermaid, syntax/diff highlighting, checkboxes, links, and fullscreen), edit text, upload and download regular files.
- `desktop-sessions` — use separate interactive sessions (Chat protected from Ctrl+C), centered Reconnect screen on disconnect, and disconnect.
- `desktop-ports` — publish a local port and remove each published mapping from its own row.

## How to get to it (user POV)

- Dashboard → **Open web** or inspector → the selected-method button, initially **Sandy Desktop**. If another method is selected, use either chevron → **Sandy Desktop**.
- With a desktop open, use **Desktop · web** in the rail to return.

## Driving it with Playwright

Preconditions: use `withSandy("ready", ...)` and `const button = name => page.getByRole("button", { name, exact: true })`. Run from each entry point.

- **Open.** `await button("Open web").click()` or `await button("Sandy Desktop").click()`. Expect `Chat · claude`, focus on `page.getByLabel("Chat input")`, no dialog, `desktop_session`, `desktop_read` and `desktop_directory`.
- **Tabs & Image.** `await button("logo.svg").click()` opens a `logo.svg` tab showing `page.getByRole("img", {name:"logo.svg"})` with a positive natural width and a `Close logo.svg` button; **Open fullscreen preview** opens the image in a modal dialog that closes when clicking outside.
- **Markdown.** `await button("README.md").click()` opens a second tab in full-width rendered **Preview** mode with headings, clickable checkboxes, aligned table, footnotes, collapsible `<details>` section, syntax/diff highlighting, embedded `Logo` image, and Mermaid diagram (`page.getByRole("group", { name: "Markdown view" }).getByRole("button", { name: "Preview", exact: true })` pressed). Clicking a checkbox toggles it live and marks the tab dirty. Click **Open fullscreen preview** to verify the wide modal dialog opens and close it with **Close fullscreen preview** or by clicking outside. Click **Text** to switch to `page.getByLabel("File contents")`, edit the draft, and switch back to **Preview** inside **Markdown view** to confirm the rendered preview reflects the unsaved draft. Clicking `[app.ts](./src/app.ts)` opens `app.ts` in its own tab.
- **HTML.** `await button("index.html").click()` opens a tab in **Preview** mode (`page.getByRole("group", { name: "HTML view" }).getByRole("button", { name: "Preview", exact: true })` pressed) showing an isolated `iframe.html-preview-frame` with `sandbox="allow-scripts"`, `referrerpolicy="no-referrer"`, `allow=""`, preserved scripts/HTTPS styles, and resolved local image data URIs; root-relative assets resolve under the file directory while encoded separators, dotfiles, and traversal paths are ignored. In browser testing mode and Storybook the frame uses `srcdoc`; the packaged app uses the loopback preview server and shows **Preview unavailable** with **Retry preview** if the handle cannot load. Switching to **Text**, editing, and returning to **Preview** updates the frame live; hidden HTML tabs release their preview handle and re-register when shown again; **Open fullscreen preview** expands it in the modal dialog.
- **Properties.** Click `await button("Actions for photo.jpg").click()` → `Properties` (`desktop_properties`) to confirm dimensions and **EXIF metadata** render.
- **File actions.** Click `await button("New file").click()`, enter `notes.md`, and submit **Create file** to call `desktop_create` and open a `notes.md` tab in **Text** mode. Click `await button("New folder").click()`, enter `docs`, and submit **Create folder**. Open `await button("Actions for notes.md").click()` → **Rename** → enter `guide.md` → **Rename** (`desktop_rename`), confirming the tab and preview path update. Open `await button("Actions for guide.md").click()` → **Download** to see `Download complete.` (`desktop_download`). Open `await button("Actions for guide.md").click()` → **Delete** → **Delete file** (`desktop_delete`), confirming the row disappears and its tab closes.
- **Sessions.** In **Chat**, pressing `Control+c` does not send `\x03`. Switch to **Terminal**, type `pwd`, verify `Tab`/`Shift+Tab` stay in the console, `Control+c` sends `\x03`, and `F6` moves focus to the selected tab. When a session ends, `.desktop-disconnected` replaces `.desktop-screen` with a focused **Reconnect** button.
- **Ports.** `await button("Ports").click()`, fill `Sandbox port` with `8080`, click **Publish port**, confirm `127.0.0.1:8080 → 8080/tcp4` appears with a **Copy** button and **Remove** button (and a toast notification in `.toasts`), then click the row's **Remove** button to restore `No published ports yet.` with a removal toast.
- **Leave.** `await button("Disconnect").click()` returns to the dashboard.

## Gotchas

- Testing mode echoes terminal input and simulates files, EXIF metadata, uploads, downloads, create/rename/delete and ports; it cannot prove full-screen TUI behavior, real terminal capability replies, real SSH EXIF extraction, or service availability.
- Multiple files stay mounted in separate tabs under **Open files**; scope **Preview**/**Text** button selectors to the **Markdown view** group.
