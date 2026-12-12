# Updates

Sandy updates itself from signed GitHub releases. The update feature owns the Updates card in Settings, its download/install state, the release-notes dialog, and the quiet probe behind the navigation rail's update marker.

## Availability checks

- The Settings card checks once automatically each app session, the first time it is shown. Opening Settings again later in the same session does not check again unless the user presses **Check for updates**.
- The rail runs a separate quiet check at startup so the version badge can show an update marker. A failed rail check is silent: the marker is informational, and Settings is the recoverable path.
- If the check finds nothing, the card returns to idle. If it fails, an error banner explains why; **Try again** is offered only when retrying can help. An updater configured with a disallowed or insecure endpoint is a configuration problem, so that error has no retry action.
- The current app version is shown as a badge when it can be read. A failed version read simply leaves the badge hidden.

## Install flow

1. **Checking for updates** — the check has a timeout so a hung connection cannot leave a spinner with no recovery.
2. **Update available** — the card names the new version. **See changes** is offered when the release has notes; **Download update** starts the install; **Not now** dismisses the offer.
3. **Downloading** — a progress bar shows the percentage when the server reports a content length, and an indeterminate "Downloading…" state otherwise. Many small progress events are coalesced so they do not re-render the app for every chunk.
4. **Installing** — the download has completed and the installer is applying it.
5. **Ready** — the new version is installed. **Restart now** relaunches Sandy into it.

There is no cancel action: once a download starts it runs to completion, and an interrupted install could leave a half-applied update. Starting a download twice is prevented even if a second click arrives before the UI updates. The updater verifies the release signature before installing anything.

Leaving the Updates card does not cancel an in-flight download, but the progress display and the final restart prompt only exist while the card is mounted. If relaunching fails, the failure is reported but cannot be retried from the card; on Windows the installer may already have exited the app. Restarting is the only way into the new version.

## Release notes

**See changes** renders the release notes as markdown. The notes are metadata from the update manifest and are not covered by the installer signature, so the rendered HTML is sanitized before display. The sanitizer is restricted to the markdown subset the dialog renders — headings, paragraphs, lists, emphasis, code, blockquotes, tables, rules and links. Forms, form controls, `<style>` elements and `style` attributes, images, SVG and other interactive or embedded content are removed, so release notes cannot draw a credential prompt or restyle the dialog. Scripts, event-handler attributes, and unsafe link schemes are removed as well. In packaged builds the app's Content Security Policy also sets `form-action 'none'`, so even a missed form could not submit. Links in the notes open in the system browser rather than navigating the app away. If the notes are empty, the button is not shown.

## Dependencies

- The Tauri updater plugin and the signed release manifest.
- The process plugin for relaunch.
- The markdown renderer and HTML sanitizer for release notes.
- Settings, which hosts the card, and the app shell's rail, which shows the marker.

## Testing notes

- In [browser testing mode](../testing-mode.md), open `?testing=update`, then Settings. The automatic check must show **Download update** even under React StrictMode. Follow the simulated download through **Restart now**.

- The accessibility suite opens the changelog from a mocked available update and verifies in real Chromium that markdown renders while scripts, event-handler images, and `javascript:` links do not survive sanitization.
- `src/test/changelog.sanitize.test.ts` runs the changelog sanitizer on a payload containing a password form, a `<style>` block, an inline `style` attribute and a tracking image, and asserts the interactive markup is gone while headings, lists, tables, code and normal links remain.
- Fixture tests should cover: no update, update available with and without notes, a retryable check failure, a non-retryable configuration failure, **Not now**, the download/installing/ready states, and a failed relaunch.
- The download, installer, and relaunch paths need a manual smoke test against a signed release on each packaged platform; they cannot be meaningfully exercised in CI.
