# Sandy Desktop

Choose **Open** or **Open sandbox** on a running sandbox. If another method is selected, use the chevron and choose **Sandy Desktop**. The desktop opens beside the left rail. Navigate away and use **Desktop · \<name\>** to return with the same sessions, tabs and draft. The folder button toggles Explorer. **Disconnect** ends Sandy’s interactive sessions and returns to the dashboard. Opening a different desktop replaces the current one. Neither action stops the sandbox, removes files or unpublishes ports.

## Explorer

Explorer starts in the SSH user's home directory. Open a folder, go up one level, refresh, or enter an absolute sandbox path and press Enter. Clear the path to return home. The current directory comes from the remote shell, independently of the terminal’s working directory and any host workspace paths. Listings include hidden files and directories. Links and special files are omitted. An unreadable folder, invalid UTF-8 filename or listing over 4 MiB reports an error; the last successful listing stays available.

Select a regular file to open **Preview**. Sandy displays PNG, JPEG, GIF, BMP, ICO, WebP, AVIF and SVG images up to 8 MiB as images in the webview. Unsupported binary files are download-only. **Download** opens the native Save dialog and writes the full file through a temporary file beside the destination. Cancelling leaves the destination alone.

Edit complete UTF-8 text files up to 1 MiB, then **Save** or press Ctrl/Cmd+S. Larger text previews show only the first 1 MiB and cannot be saved. A dot marks an unsaved draft. Save or discard before switching files, disconnecting or opening another desktop. Saving compares the original bytes with the current file before replacing it and preserves file permissions. An external edit or a failed save leaves the draft available to copy. **Discard** rereads the file. Edits to existing files inside shared workspaces can affect the host.

Recently visited folders and small previews appear from a per-desktop memory cache while SSH refreshes them. Background reads cannot replace an edited draft. Switching tabs keeps the open file and port report mounted. Use **Reload**, **Refresh folder** or **Refresh ports** to see external changes.

Choose **Upload files** to copy into the displayed folder. Dragging over a folder highlights that folder; dropping elsewhere in Explorer copies into the highlighted current directory. Drops outside Explorer are ignored. The native picker or a one-use OS drop supplies local paths. Each regular file is streamed over SSH into a temporary file, checked for length and renamed without overwriting an existing file. There is no link or ongoing sync with the source. Sandy rejects folders, local links and upload destinations on separate mounts (including potentially host-shared folders); use a directory on the sandbox root filesystem. A failure stops the batch; earlier copies remain. Transfers can finish after disconnect. Reads have a 20-second deadline and transfers a ten-minute deadline per file.

## Terminal and Chat

**Chat** opens first and takes keyboard focus. A configured agent runs through `sbx run --name <name>` with its own interface, credentials, permissions and workspace. For shell-only or unspecified agents Sandy probes the sandbox over SSH, starting with OpenCode, then Claude, Codex, Copilot, Cursor, Devin, Docker Agent, Droid, Gemini and Kiro. It launches the first installed command and displays its name. If none is found, install an agent in **Terminal** and choose **Reconnect**.

**Terminal** opens an independent interactive SSH shell. Both sessions use native pseudo-terminals rendered by xterm.js, keep up to 10,000 lines of scrollback, forward input and size changes and offer **Reconnect** after exit or failure. Shift+Tab leaves the terminal; Escape is available to the remote application. Terminal and chat I/O and file data are excluded from Sandy's logs.

Sandy requires the system OpenSSH client, the managed `<name>.sbx` alias from `sbx setup ssh`, and a sandbox shell with GNU `find`, `cmp` and coreutils. If SSH fails, check sign-in and the SSH setup in [Setup](setup.md), then retry the folder read or reconnect. The installed CLI’s local list determines the sandbox name, running state and configured agent. Sandy checks it before starting a new session or file operation. Overlapping checks share one CLI read. If the dashboard reports a stopped sandbox, start it there to resume.

## Ports

Run a TCP service listening on `0.0.0.0` inside the sandbox. On **Ports**, enter its port and optionally a different host port (1–65535), then choose **Publish**. Access it at `127.0.0.1:<host port>` on this computer. Use the same values and **Unpublish** to remove the mapping. Sandy requests an explicit IPv4 loopback binding through `sbx port publish` and `unpublish`. The **Published ports** report is the CLI's `sbx port ls` output; refresh to see outside changes. A failed operation or listing reports the CLI error. Bindings persist across disconnects and may be inactive while the sandbox is stopped.

## Verification

- In browser testing mode open `web` from both entry points. Verify Chat focus, view `logo.svg`, edit `src/app.ts`, visit Settings and return, save and reread the file. Test an invalid path, duplicate upload, download, failed read, conflict and discard. Check independent console buffers, wheel scrolling and compact layout at 600 × 480. Publish and unpublish a mapping, verifying the refreshed report. Browser fixtures only echo input and simulate files and ports.
- On a shell-only sandbox, check no-agent recovery, OpenCode preference and fallback to a second installed agent. Drop files onto both a folder row and blank Explorer space. Compare source and destination after editing either copy and check that uploads into a host mount are rejected.
- In the packaged app use a disposable sandbox. Test SSH setup failure and recovery, Ctrl+C, terminal resizing, an agent conversation, tab switching and disconnect during startup. Check that the local SSH and agent processes exit. Verify an OS file drop, native picker cancellation, duplicate filenames, spaces and quotes, a binary round trip and an interrupted download. Start a test server, publish and visit it from the host, then unpublish and verify it becomes unreachable. Repeat on Linux, Windows and macOS.
