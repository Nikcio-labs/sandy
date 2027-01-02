# Updates

Sandy updates from signed GitHub releases via the Updates card in Settings and a quiet startup probe behind the rail's version label.

```mermaid
%% title: Update install lifecycle
flowchart LR
  idle["Idle"] -->|Check| checking["Checking"]
  checking -->|Found| avail["Available"]
  avail -->|Download| down["Downloading"]
  down --> install["Installing"]
  install --> ready["Ready (Restart)"]
  avail -->|Not now| idle
```

## Availability checks and rail shortcut

- The Settings card auto-checks once per app session when first opened; returning later stays idle until **Check for updates** is pressed.
- A separate quiet probe powers the rail footer shortcut. When an update is available, the footer version becomes a full-width button opening Settings home (closing any open pane); without an update it is plain text. Compact rails show an update icon while keeping the version in the accessible name.
- The footer reserves its height from first paint so late version/probe results never shift **Settings** above it.
- Failed checks show an error banner; **Try again** appears only when retrying helps (not for disallowed/insecure updater endpoints).

## Install flow

1. **Checking for updates** — bounded by a timeout so hung requests recover cleanly.
2. **Update available** — shows version, optional **See changes**, **Download update**, and **Not now**.
3. **Downloading** — native `<progress>` driven by `value` (no inline styles, respecting `style-src 'self'` CSP), labelled `Update download progress`, coalescing frequent chunks. Unknown content length leaves the bar empty without a percentage.
4. **Installing** — applies the verified installer once download completes (no cancel; duplicate clicks blocked).
5. **Ready** — **Restart now** relaunches Sandy. Leaving the card does not cancel a download, though progress/restart controls appear only while mounted. Failed relaunches cannot retry from the card (Windows may have already exited).

Sandy enforces `requireSignedVersion` in `src-tauri/tauri.conf.json`: the manifest version must match the signed trusted comment inside the installer signature (requiring Tauri CLI 2.12.0+).

## Release notes sanitization

- **See changes** renders Markdown in a fixed-header dialog with **Close changelog** pinned top-right at every width.
- Notes are unsigned manifest metadata and are sanitized to headings, paragraphs, lists, emphasis, code (`<pre tabindex="0">`), blockquotes, tables, rules, and links. Forms, `<style>`, inline `style`, images, SVG, scripts, event handlers, `data-*`, and `aria-*` attributes are stripped (`href` alone survives).
- Only absolute `https://` links open in the system browser; all other link schemes do nothing. Bodies over 125,000 characters truncate before parsing, and recursion-depth overflow falls back safely to escaped plain text.

## Release signing

- Platform builds sign updater bundles with a throwaway runner key (read-only repo access, uploaded as run artifacts only).
- A separate signing job (fresh runner, pinned Tauri CLI, lifecycle scripts disabled) downloads each build into isolated directories, verifies exact expected filenames (excluding `linuxdeploy` `.AppImage` helpers), runs `tauri signer sign --app-version <version>` using `UPDATER_SIGNING_KEY` / `UPDATER_SIGNING_KEY_PASSWORD`, verifies against `plugins.updater.pubkey`, and uploads assets and `.sig` files to the draft release.
- The manifest job runs only after `.sig` files are uploaded, failing if any signature is missing, empty, or stale.

## Dependencies

- Tauri updater plugin, process plugin (relaunch), Markdown renderer + HTML sanitizer, Settings host, and app shell rail.

## Testing notes

- Run `pnpm test:properties both fuzzUpdates` and `updates` (changelog open/close, dismiss/recheck, download to **Restart now**).
- Cover `rail-footer-stability.test.tsx`, `changelog-layout.test.tsx`, `changelog.sanitize.test.ts`, `changelog-bounds.test.tsx`, link scheme interception, native `<progress>` with no inline `style`, and `node --test scripts/release-signing.test.mjs`.
- Smoke-test download, install, and relaunch against a real signed release per platform.
