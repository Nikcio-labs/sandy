# Updates

Sandy updates itself from signed GitHub releases. The update feature owns the Updates card in Settings, its download/install state, the release-notes dialog, and the quiet probe behind the navigation rail's update shortcut.

## Availability checks

- The Settings card checks once automatically each app session, the first time it is shown. When idle, **Check for updates** sits alongside the installed version. Opening Settings again later in the same session does not check again unless the user presses it.
- The rail runs a separate quiet check at startup so the version label can show an update marker. A failed rail check is silent: the marker is informational, and Settings is the recoverable path.
- When an update is available, the rail's version label is a button that opens the Settings home, where the Updates card can check for and install it. The button fills the footer strip under the rule, so the whole area below the line responds, not just the label. It closes any open settings pane so the card is always visible. Without an available update the label is plain text, so it does not look or act clickable.
- The compact rail shows just the update icon when an update is available. The button's accessible name still includes the version.
- If the check finds nothing, the card returns to idle. If it fails, an error banner explains why; **Try again** is offered only when retrying can help. An updater configured with a disallowed or insecure endpoint is a configuration problem, so that error has no retry action.
- The current app version is shown in the rail and as plain text under the Updates heading when it can be read. A failed version read simply leaves both hidden.

## Install flow

1. **Checking for updates** — the check has a timeout so a hung connection cannot leave a spinner with no recovery.
2. **Update available** — the card names the new version. **See changes** is offered when the release has notes; **Download update** starts the install; **Not now** dismisses the offer.
3. **Downloading** — a progress bar fills from the bytes received and the label shows the percentage when the server reports a content length. Without a content length the bar stays empty and the label reads "Downloading…" with no percentage. The bar is a native progress element driven by its `value` attribute, because the packaged app's CSP (`style-src 'self'`) blocks inline style attributes and would leave a style-driven fill at its unstyled width. Many small progress events are coalesced so they do not re-render the app for every chunk.
4. **Installing** — the download has completed and the installer is applying it.
5. **Ready** — the new version is installed. **Restart now** relaunches Sandy into it.

There is no cancel action: once a download starts it runs to completion, and an interrupted install could leave a half-applied update. Starting a download twice is prevented even if a second click arrives before the UI updates. The updater verifies the release signature before installing anything.

The update manifest itself is fetched over TLS but is not signed; the installer signature only covers the artifact. Sandy requires the version announced by the manifest to match the version recorded in the signature's signed trusted comment (`requireSignedVersion` in `src-tauri/tauri.conf.json`), so a crafted manifest cannot pair a newer version with an older, genuinely signed installer to force a downgrade. A release whose signature records no version is rejected instead of installed, and the download fails in the card like any other install error. Releases therefore have to be built with a Tauri CLI that records the app version in the signature (2.12.0 and later); `pnpm tauri build` does this automatically.

Leaving the Updates card does not cancel an in-flight download, but the progress display and the final restart prompt only exist while the card is mounted. If relaunching fails, the failure is reported but cannot be retried from the card; on Windows the installer may already have exited the app. Restarting is the only way into the new version.

## Release notes

**See changes** renders the release notes as markdown. The dialog's **Close changelog** button stays in the panel's top-right corner at every window width, and the title keeps clear of it however long the version string is. The notes are metadata from the update manifest and are not covered by the installer signature, so the rendered HTML is sanitized before display. The sanitizer is restricted to the markdown subset the dialog renders — headings, paragraphs, lists, emphasis, code, blockquotes, tables, rules and links. Forms, form controls, `<style>` elements and `style` attributes, images, SVG and other interactive or embedded content are removed, so release notes cannot draw a credential prompt or restyle the dialog. Scripts, event-handler attributes, and unsafe link schemes are removed as well. Only `href` survives on the remaining elements: `data-*` and `aria-*` attributes are dropped too, so a note cannot give a link a different accessible name or hide content from assistive technology. In packaged builds the app's Content Security Policy also sets `form-action 'none'`, so even a missed form could not submit. No link in the notes can navigate the app away from the running window: only absolute `https` links leave for the system browser, while `http`, relative, protocol-relative, fragment, empty, and `mailto:` links do nothing. If the notes are empty, the button is not shown.

Rendering is bounded and cannot fail the app: the markdown parser may nest block containers roughly 16 levels deep, and the dialog shows at most 125,000 characters of a note (GitHub's release-body limit). A note that nests deeper, or that the parser rejects, is displayed as escaped plain text. The bound applies to the parser's recursion rather than to a particular marker pattern, so a crafted manifest body cannot exhaust the parser's stack, blank the window, or block the UI thread however it builds the nesting; ordinary notes are unaffected.

## Release signing

Every release must carry updater signatures made with the long-lived key whose public half is in `plugins.updater.pubkey`. The release workflow keeps that key away from code that runs during the build and keeps release-asset writes away from the build:

- Each platform build signs its updater bundles with a throwaway key generated on the runner. `createUpdaterArtifacts` requires a key to produce the bundles, but those signatures are never published, and the Microsoft Store build only ever sees the throwaway key. Build jobs have read-only repository access and upload their outputs as this workflow run's artifacts, never to the draft release.
- A separate signing job runs after every build on a fresh runner. It installs the pinned Tauri CLI with dependency lifecycle scripts disabled and downloads the run's build artifacts (not the draft release) into one directory per build leg. Each leg may only contribute the assets its target produces: the expected name patterns are bound to the leg's upload name, every file in the leg's directory must be one of them, and each must appear exactly once. A leg with an unexpected file, a directory or symlink, a missing or mismatching per-leg `SHA256SUMS-*`, or an asset that belongs to another target fails the release before anything is signed, as does a file name produced by two legs. Only the validated bundles are signed with `tauri signer sign --app-version <version>`; the version comes from the release tag and must match the manifest's `version`, because the signature is bound to it. A signature made by a key that does not match `plugins.updater.pubkey` fails the job instead of being published. Only after signing does this job upload the validated bundles, their `.sig` files, and the per-leg checksums to the draft release. Helper binaries the bundler downloads beside the bundles are not published.
- The manifest job starts only after the signing job has uploaded the `.sig` files. It reads each signature from the release, so a missing, empty, or stale signature fails the release instead of publishing an update the app cannot verify.

The artifact flow closes the gap between building and signing: a leaked release-write token or a compromised later step cannot swap a bundle for the signing job to sign, and one build leg cannot substitute another target's asset because each leg is confined to its own directory and the names its target is expected to produce. It does not make a compromised build trustworthy — the signing job still signs the bytes that build produced — so the build environment and pinned dependencies remain part of the trust boundary.

The real key is the `UPDATER_SIGNING_KEY` repository secret; `UPDATER_SIGNING_KEY_PASSWORD` holds its password. To rotate the key, generate a pair, replace the secret, and update `plugins.updater.pubkey`; an installed copy that still embeds the previous public key only accepts updates signed with the previous key.


## Dependencies

- The Tauri updater plugin and the signed release manifest.
- The process plugin for relaunch.
- The markdown renderer and HTML sanitizer for release notes.
- Settings, which hosts the card, and the app shell's rail, which shows the shortcut that opens it.

## Testing notes

- In [browser testing mode](../testing-mode.md), open `?testing=update` and click the marked version label. Settings must open on the Updates card, whose automatic check shows **Download update** even under React StrictMode. Follow the simulated download through **Restart now**.

- The accessibility suite uses a mocked available update to check that the rail shortcut covers the whole footer strip under the rule, opens the Updates card from a settings pane, and stays inert when no update exists.
- A component test asserts the installed version renders as plain text under the Updates heading rather than as a status badge.
- The same suite opens the changelog from a mocked available update and verifies in real Chromium that markdown renders while scripts, event-handler images, and `javascript:` links do not survive sanitization.
- `src/test/changelog-layout.test.tsx` mounts the Updates card and asserts the dialog's close button stays at the panel's top-right corner while the card's own heading styles apply, so card CSS cannot pull it into the title row.
- `src/test/changelog.sanitize.test.ts` runs the changelog sanitizer on a payload containing a password form, a `<style>` block, an inline `style` attribute and a tracking image, and asserts the interactive markup is gone while headings, lists, tables, code and normal links remain. A second case feeds links and paragraphs carrying `data-*` and `aria-*` attributes and asserts none survive while `href` still does.
- `src/test/changelog-bounds.test.tsx` opens the changelog from a mocked update whose notes are the 3.3 KB blockquote run that exhausts the markdown parser's stack, a ~12 KB deep-quote/long-line note, and 355 levels of indentation-nested list items (the same depth without repeated markers). Each must open within two seconds with the app and dialog still mounted, the note shown as plain text, and no error escaping render.
- A component regression test clicks fragment, relative, protocol-relative, empty (`[text]()` and `<a href="">`), `mailto:`, and `https:` links: every click must be intercepted and only the `https:` link may reach the opener.
- A component test holds a simulated download at a partial byte count and asserts the bar is a native progress element with the matching value, no inline `style` attribute, and the unchanged label; it fails on markup that drives the fill with an inline transform. A second case covers an unknown content length.
- Fixture tests should cover: no update, update available with and without notes, a retryable check failure, a non-retryable configuration failure, **Not now**, the download/installing/ready states, and a failed relaunch.
- `scripts/release-signing.test.mjs` guards the release workflow itself: the updater secret appears only in the signing job, artifacts download into one directory per build leg, every leg in the build matrix has an expected-asset entry (so a new target cannot be added without teaching the signing job its names), and the signing job rejects assets that are unexpected for their leg, missing, not a regular file, duplicated across legs, or whose per-leg checksums do not match. The same file runs the signing job's shell against fixture trees named like the published `v0.8.0` assets, with the Tauri CLI and `gh` stubbed, so the accept and reject paths are exercised rather than only read as text.
- The download, installer, and relaunch paths need a manual smoke test against a signed release on each packaged platform; they cannot be meaningfully exercised in CI.
