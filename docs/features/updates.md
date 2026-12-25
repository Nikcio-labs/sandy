# Updates

Sandy updates itself from signed GitHub releases. The update feature owns the Updates card in Settings, its download/install state, the release-notes dialog, and the quiet probe behind the navigation rail's update shortcut.

## Availability checks

- The Settings card checks once automatically each app session, the first time it is shown. When idle, **Check for updates** sits alongside the installed version. Opening Settings again later in the same session does not check again unless the user presses it.
- The rail runs a separate quiet check at startup so the version label can show an update marker. A failed rail check is silent: the marker is informational, and Settings is the recoverable path.
- When an update is available, the rail's version label is a button that opens the Settings home, where the Updates card can check for and install it. The button fills the footer strip under the rule, so the whole area below the line responds, not just the label. It closes any open settings pane so the card is always visible. Without an available update the label is plain text, so it does not look or act clickable.
- The footer reserves the height of its update-shortcut state from first paint, and the plain version label and that shortcut share the same box. The version read and the quiet update probe resolve at unrelated times — in production the probe can land up to its 30-second timeout after the window looks settled — so without the reservation the whole strip would appear late and move the Settings item above it by up to 42px on the compact rail.
- The compact rail hides the version text and shows just the update icon when an update is available. The button's accessible name still includes the version. The strip stays reserved there too (its top rule only appears once there is an update), so the marker cannot push Settings upward.
- If the check finds nothing, the card returns to idle. If it fails, an error banner explains why; **Try again** is offered only when retrying can help. An updater configured with a disallowed or insecure endpoint is a configuration problem, so that error has no retry action.
- The current app version is shown in the rail and as plain text under the Updates heading when it can be read. A failed version read simply leaves both hidden; the rail's footer strip keeps its reserved height instead of collapsing.

## Install flow

1. **Checking for updates** — the check has a timeout so a hung connection cannot leave a spinner with no recovery.
2. **Update available** — the card names the new version. **See changes** is offered when the release has notes; **Download update** starts the install; **Not now** dismisses the offer.
3. **Downloading** — a progress bar fills from the bytes received and the label shows the percentage when the server reports a content length. The bar has the accessible label `Update download progress`. Without a content length the bar stays empty and the label reads "Downloading…" with no percentage. The bar is a native progress element driven by its `value` attribute, because the packaged app's CSP (`style-src 'self'`) blocks inline style attributes and would leave a style-driven fill at its unstyled width. Many small progress events are coalesced so they do not re-render the app for every chunk.
4. **Installing** — the download has completed and the installer is applying it.
5. **Ready** — the new version is installed. **Restart now** relaunches Sandy into it.

There is no cancel action: once a download starts it runs to completion, and an interrupted install could leave a half-applied update. Starting a download twice is prevented even if a second click arrives before the UI updates. The updater verifies the release signature before installing anything.

The update manifest itself is fetched over TLS but is not signed; the installer signature only covers the artifact. Sandy requires the version announced by the manifest to match the version recorded in the signature's signed trusted comment (`requireSignedVersion` in `src-tauri/tauri.conf.json`), so a crafted manifest cannot pair a newer version with an older, genuinely signed installer to force a downgrade. A release whose signature records no version is rejected instead of installed, and the download fails in the card like any other install error. Releases therefore have to be built with a Tauri CLI that records the app version in the signature (2.12.0 and later); `pnpm tauri build` does this automatically.

Leaving the Updates card does not cancel an in-flight download, but the progress display and the final restart prompt only exist while the card is mounted. If relaunching fails, the failure is reported but cannot be retried from the card; on Windows the installer may already have exited the app. Restarting is the only way into the new version.

## Release notes

**See changes** renders the release notes as markdown. The dialog's **Close changelog** button stays in the panel's top-right corner at every window width, and the title keeps clear of it however long the version string is. The header stays pinned while long notes scroll beneath it. The notes are metadata from the update manifest and are not covered by the installer signature, so the rendered HTML is sanitized before display. The sanitizer is restricted to the markdown subset the dialog renders — headings, paragraphs, lists, emphasis, code, blockquotes, tables, rules and links. Code blocks are scrollable and rendered as `<pre tabindex="0">`, so keyboard users can focus and scroll long code. Forms, form controls, `<style>` elements and `style` attributes, images, SVG and other interactive or embedded content are removed, so release notes cannot draw a credential prompt or restyle the dialog. Scripts, event-handler attributes, and unsafe link schemes are removed as well. Among source attributes only `href` survives on the remaining elements: `data-*` and `aria-*` attributes are dropped too, so a note cannot give a link a different accessible name or hide content from assistive technology. After sanitization, code blocks alone receive a fixed `tabindex="0"`. In packaged builds the app's Content Security Policy also sets `form-action 'none'`, so even a missed form could not submit. No link in the notes can navigate the app away from the running window: only absolute `https` links leave for the system browser, while `http`, relative, protocol-relative, fragment, empty, and `mailto:` links do nothing. Notes longer than 125,000 characters (GitHub's release-body cap) are truncated before parsing, and markdown lexing bounds both block and inline recursion depth (falling back to plain text with preserved line breaks on overflow or parser failure so crafted notes cannot crash the dialog or blank the window). If the notes are empty, the button is not shown.

## Release timing

Release Please refreshes the release PR daily at 06:17 UTC. To include newer commits before merging, run **Actions → Release Please → Run workflow** on `main` and review the refreshed changelog and version. Scheduled and manual refreshes only maintain the PR. Merging its version manifest into `main` immediately starts release creation, followed by packaging, signing and publication. If that push run fails, re-run the failed jobs on the original run.

## Release signing

Every release must carry updater signatures made with the long-lived key whose public half is in `plugins.updater.pubkey`. The release workflow keeps that key away from code that runs during the build and keeps release-asset writes away from the build:

- Each platform build signs its updater bundles with a throwaway key generated on the runner. `createUpdaterArtifacts` requires a key to produce the bundles, but those signatures are never published, and the Microsoft Store build only ever sees the throwaway key. Build jobs have read-only repository access and upload their outputs as this workflow run's artifacts, never to the draft release.
- A separate signing job runs on a fresh runner with the pinned Tauri CLI and dependency lifecycle scripts disabled. It downloads each build into its own directory, including separate directories for the regular and Microsoft Store Windows installers. Before the signing key is available, the job stages only the exact filenames expected for each target and release tag. Missing, extra, duplicate or non-regular files stop the release. Linux packaging excludes the `linuxdeploy` helpers that also have an `.AppImage` extension.
- The signing step runs `tauri signer sign --app-version <version>` on each updater bundle. The version comes from the release tag and must match the manifest's `version`, because the signature is bound to it. A signature made by a key that does not match `plugins.updater.pubkey` fails the job instead of being published. The step uploads the staged assets and updater `.sig` files to the draft release. GitHub displays the SHA-256 digest of each asset on the release page.
- The manifest job starts only after the signing job has uploaded the `.sig` files. It reads each signature from the release, so a missing, empty, or stale signature fails the release instead of publishing an update the app cannot verify.

The signing job reads this run's artifacts, never the editable draft release. A file in the wrong target's directory cannot replace another target's installer. This checks which files are signed, not whether their contents are trustworthy: the build environments and pinned dependencies remain part of the trust boundary.

The real key is the `UPDATER_SIGNING_KEY` repository secret; `UPDATER_SIGNING_KEY_PASSWORD` holds its password. To rotate the key, generate a pair, replace the secret, and update `plugins.updater.pubkey`; an installed copy that still embeds the previous public key only accepts updates signed with the previous key.


## Dependencies

- The Tauri updater plugin and the signed release manifest.
- The process plugin for relaunch.
- The markdown renderer and HTML sanitizer for release notes.
- Settings, which hosts the card, and the app shell's rail, which shows the shortcut that opens it.

## Testing notes

- In [browser testing mode](../testing-mode.md), open `?testing=update` and click the marked version label. Settings must open on the Updates card, whose automatic check shows **Download update** even under React StrictMode. Follow the simulated download through **Restart now**.

- The accessibility suite uses a mocked available update to check that the rail shortcut covers the whole footer strip under the rule, opens the Updates card from a settings pane, and stays inert when no update exists.
- `src/test/rail-footer-stability.test.tsx` holds the version read and the update probe open, then samples the Settings nav item at 1280×800 and 800×600 while both are pending and after each settles. It asserts the item never moves: the footer's height is reserved, so the footer and the update marker can arrive late without shifting anything above. It fails on a build that inserts the footer when the reads resolve.
- A component test asserts the installed version renders as plain text under the Updates heading rather than as a status badge.
- The same suite opens the changelog from a mocked available update and verifies in real Chromium that markdown renders while scripts, event-handler images, and `javascript:` links do not survive sanitization.
- `src/test/changelog-layout.test.tsx` mounts the Updates card and asserts the dialog's close button stays at the panel's top-right corner while the card's own heading styles apply, so card CSS cannot pull it into the title row. It also checks title clearance at desktop and compact widths and that the button stays visible and clickable without jumping the scroll when long release notes scroll.
- `src/test/changelog.sanitize.test.ts` runs the changelog sanitizer on a payload containing a password form, a `<style>` block, an inline `style` attribute and a tracking image, and asserts the interactive markup is gone while headings, lists, tables, code blocks with `tabindex="0"`, and normal links remain. Additional cases assert `data-*` and `aria-*` attributes are dropped while `href` survives, deeply nested blockquotes, indented lists, and inline emphasis fall back to plain text without throwing, and oversized bodies are truncated.
- `src/test/changelog-bounds.test.tsx` mounts the Updates card in Chromium and opens **See changes** on crashing blockquote and inline emphasis notes, verifying the dialog stays mounted and renders escaped plain text with preserved line breaks.
- A component regression test clicks fragment, relative, protocol-relative, empty (`[text]()` and `<a href="">`), `mailto:`, and `https:` links: every click must be intercepted and only the `https:` link may reach the opener.
- A component test holds a simulated download at a partial byte count and asserts the bar is a native progress element with the matching value, no inline `style` attribute, and the unchanged label; it fails on markup that drives the fill with an inline transform. A second case covers an unknown content length.
- Fixture tests should cover: no update, update available with and without notes, a retryable check failure, a non-retryable configuration failure, **Not now**, the download/installing/ready states, and a failed relaunch.
- On Linux, `node --test scripts/release-signing.test.mjs` exercises packaging, staging and signing with fixture assets, a disposable Tauri key and a stubbed GitHub upload. When adding a build target or changing bundle names, update the staging list and fixtures together.
- The download, installer, and relaunch paths need a manual smoke test against a signed release on each packaged platform; they cannot be meaningfully exercised in CI.
