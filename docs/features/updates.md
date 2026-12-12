# Updates

Sandy updates itself from signed GitHub releases. The update feature owns the Updates card in Settings, its download/install state, the release-notes dialog, and the quiet probe behind the navigation rail's update shortcut.

## Availability checks

- The Settings card checks once automatically each app session, the first time it is shown. Opening Settings again later in the same session does not check again unless the user presses **Check for updates**.
- The rail runs a separate quiet check at startup so the version label can show an update marker. A failed rail check is silent: the marker is informational, and Settings is the recoverable path.
- When an update is available, the rail's version label is a button that opens the Settings home, where the Updates card can check for and install it. It closes any open settings pane so the card is always visible. Without an available update the label is plain text, so it does not look or act clickable.
- If the check finds nothing, the card returns to idle. If it fails, an error banner explains why; **Try again** is offered only when retrying can help. An updater configured with a disallowed or insecure endpoint is a configuration problem, so that error has no retry action.
- The current app version is shown in the rail and as a Settings badge when it can be read. A failed version read simply leaves both hidden.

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

**See changes** renders the release notes as markdown. The notes and their links are metadata from the update manifest and are not covered by the installer signature; only the downloaded installer is signed and checked. The dialog states this at the top with an **Unsigned release metadata** notice. Every link in the notes is rendered as plain text: no `href` or anchor survives, so a manifest that only replaced the notes cannot hand the user an actionable URL from inside the trusted update surface. For a markdown link `[label](https://example.com/target)` only the label remains; an autolink's URL survives because the URL is already its visible text. Nothing in the dialog can open either target.

The rendered HTML is sanitized before display. The sanitizer is restricted to the markdown subset the dialog renders — headings, paragraphs, lists, emphasis, code, blockquotes, tables and rules. Forms, form controls, `<style>` elements and `style` attributes, images, SVG, links and other interactive or embedded content are removed, so release notes cannot draw a credential prompt or restyle the dialog. Scripts, event-handler attributes, and all link schemes are removed as well. In packaged builds the app's Content Security Policy also sets `form-action 'none'`, so even a missed form could not submit. If the notes are empty, the button is not shown.

The notice does not authenticate the prose. Someone who can replace the manifest can still write misleading text; they just cannot make the app launch a URL for it. Treat the notes as a convenience and check anything consequential against the release page on GitHub.

## Release signing

Every release must carry updater signatures made with the long-lived key whose public half is in `plugins.updater.pubkey`. The release workflow keeps that key away from code that runs during the build and keeps release-asset writes away from the build:

- Each platform build signs its updater bundles with a throwaway key generated on the runner. `createUpdaterArtifacts` requires a key to produce the bundles, but those signatures are never published, and the Microsoft Store build only ever sees the throwaway key. Build jobs have read-only repository access and upload their outputs as this workflow run's artifacts, never to the draft release.
- A separate signing job runs after every build on a fresh runner. It installs the pinned Tauri CLI with dependency lifecycle scripts disabled, downloads the run's build artifacts (not the draft release), and signs each updater bundle with `tauri signer sign --app-version <version>`. The version comes from the release tag and must match the manifest's `version`, because the signature is bound to it. A signature made by a key that does not match `plugins.updater.pubkey` fails the job instead of being published. Only after signing does this job upload the bundles, their `.sig` files, and the per-target checksums to the draft release.
- The manifest job starts only after the signing job has uploaded the `.sig` files. It reads each signature from the release, so a missing, empty, or stale signature fails the release instead of publishing an update the app cannot verify.

The artifact flow closes the gap between building and signing: a leaked release-write token or a compromised later step cannot swap a bundle for the signing job to sign. It does not make a compromised build trustworthy — the signing job still signs the bytes that build produced — so the build environment and pinned dependencies remain part of the trust boundary.

The real key is the `UPDATER_SIGNING_KEY` repository secret; `UPDATER_SIGNING_KEY_PASSWORD` holds its password. To rotate the key, generate a pair, replace the secret, and update `plugins.updater.pubkey`; an installed copy that still embeds the previous public key only accepts updates signed with the previous key.


## Dependencies

- The Tauri updater plugin and the signed release manifest.
- The process plugin for relaunch.
- The markdown renderer and HTML sanitizer for release notes.
- Settings, which hosts the card, and the app shell's rail, which shows the shortcut that opens it.

## Testing notes

- In [browser testing mode](../testing-mode.md), open `?testing=update` and click the marked version label. Settings must open on the Updates card, whose automatic check shows **Download update** even under React StrictMode. Follow the simulated download through **Restart now**.

- The accessibility suite uses a mocked available update to check that the rail shortcut opens the Updates card from a settings pane and that the label stays inert when no update exists.
- The same suite opens the changelog from a mocked available update and verifies in real Chromium that markdown renders while scripts, event-handler images, and links do not survive sanitization, and that the **Unsigned release metadata** notice is present.
- `src/test/changelog.sanitize.test.ts` runs the changelog sanitizer on a payload containing a password form, a `<style>` block, an inline `style` attribute and a tracking image, and asserts the interactive markup is gone while headings, lists, tables and code remain. It also asserts a markdown link keeps its text but loses its anchor and `href`.
- `src/test/changelog-untrusted.test.tsx` mounts the dialog with fragment, relative, external, autolink, raw-anchor and `javascript:` links and asserts the notice is shown, no anchor or `href` survives, an autolink's URL text remains readable, and clicking the body reaches no opener.
- A component test holds a simulated download at a partial byte count and asserts the bar is a native progress element with the matching value, no inline `style` attribute, and the unchanged label; it fails on markup that drives the fill with an inline transform. A second case covers an unknown content length.
- Fixture tests should cover: no update, update available with and without notes, a retryable check failure, a non-retryable configuration failure, **Not now**, the download/installing/ready states, and a failed relaunch.
- The download, installer, and relaunch paths need a manual smoke test against a signed release on each packaged platform; they cannot be meaningfully exercised in CI.
