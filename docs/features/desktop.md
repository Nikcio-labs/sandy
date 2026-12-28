# Sandy Desktop

On the dashboard, choose **Open** or **Open sandbox** on a running sandbox, then **Sandy Desktop** → **Open Desktop**. The desktop fills the main window. The folder button toggles Explorer to make room for a wider terminal. **Disconnect** returns to the dashboard and ends Sandy’s interactive sessions. It does not issue a stop command, remove files or unpublish ports.

## Explorer

Explorer starts in the SSH user's home directory. Open a folder, go up one level, refresh, or enter an absolute sandbox path and press Enter. Clear the path to return home. The current directory comes from the remote shell, independently of the terminal’s working directory and any host workspace paths. Listings include hidden files and directories. Links and special files are omitted. An unreadable folder, invalid UTF-8 filename or listing over 4 MiB reports an error; the last successful listing stays available.

Select a regular file for a read-only text preview (first 128 KiB). Files containing NUL bytes in the preview are marked binary. **Download** opens the native Save dialog and writes the full file through a temporary file beside the destination. Cancelling leaves the destination alone.

Choose **Upload files** or drop local files on the desktop with Explorer visible. The native picker or one-use OS drop supplies the local paths. Regular files are copied sequentially to the displayed folder over SSH. Uploads stage a temporary file in that folder, check the byte count and create the destination without replacing existing files. Folders and local links are rejected. A failure stops the batch; earlier successful copies remain. A refresh follows the attempt. Transfers run independently of the interactive sessions and can finish after disconnect. Reads have a 20-second deadline and transfers a ten-minute deadline per file.

## Terminal and Chat

**Terminal** opens an interactive SSH shell. **Chat** starts the sandbox's own interactive agent with `sbx run --name <name>` on first selection. It uses that agent’s interface, credentials, permissions and workspace. Shell-only or unreported agents show an unavailable message. Each tab has its own native pseudo-terminal rendered by xterm.js. They stay connected across tab switches, forward input and window size changes, and offer **Reconnect** after exit or failure. Shift+Tab leaves the terminal; Escape is available to the remote application. Terminal and chat I/O and file data are excluded from Sandy's logs.

Sandy requires the system OpenSSH client, the managed `<name>.sbx` alias from `sbx setup ssh`, and a sandbox shell with GNU `find` and coreutils. If SSH fails, check sign-in and the SSH setup in [Setup](setup.md), then retry the folder read or reconnect. The installed CLI’s local list determines the sandbox name, running state and agent. Sandy checks it before starting a new session or file operation. If the dashboard reports a stopped sandbox, disconnect and start it again.

## Ports

Run a TCP service listening on `0.0.0.0` inside the sandbox. On **Ports**, enter its port and optionally a different host port (1–65535), then choose **Publish**. Access it at `127.0.0.1:<host port>` on this computer. Use the same values and **Unpublish** to remove the mapping. Sandy requests an explicit IPv4 loopback binding through `sbx port publish` and `unpublish`. The **Published ports** report is the CLI's `sbx port ls` output; refresh to see outside changes. A failed operation or listing reports the CLI error. Bindings persist across disconnects and may be inactive while the sandbox is stopped.

## Verification

- In browser testing mode open `web` from both entry points, use Explorer to preview `src/app.ts`, upload, refresh, preview `upload.txt`, download and return to the parent. Check an invalid path, a duplicate upload and a forced read failure. Switch between Terminal and Chat and check their independent buffers, including at 600 × 480. Publish and unpublish a mapping, verifying the refreshed report. Browser fixtures only echo input and simulate files and ports.
- In the packaged app use a disposable sandbox. Test SSH setup failure and recovery, Ctrl+C, terminal resizing, an agent conversation, tab switching and disconnect during startup. Check that the local SSH and agent processes exit. Verify an OS file drop, native picker cancellation, duplicate filenames, spaces and quotes, a binary round trip and an interrupted download. Start a test server, publish and visit it from the host, then unpublish and verify it becomes unreachable. Repeat on Linux, Windows and macOS.
