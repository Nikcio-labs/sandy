# Settings

Settings hosts the Updates card and four independent panes sharing the app's page width and gutter. Navigating away closes the open pane; the rail's update shortcut always returns to the Settings home. Setup-check failures (**Try again**) and temporarily unavailable checks (**Check again**) surface here without background polling.

| Pane | Purpose |
| --- | --- |
| **Kit providers** | Configure GitHub repositories and local folders for kit discovery. |
| **Secrets** | View, add, replace, and remove `sbx` service secrets (read-only view for registry credentials). |
| **Sandbox settings** | Generic editor for every key reported by `sbx settings`. |
| **Advanced** | Filter, inspect, copy, open, and clear Sandy's diagnostic JSONL log. |

## Kit providers

- Add GitHub repositories (`owner/repo` or URL + optional **Version** combobox) or local folders (**Browse…** or absolute path, scanned fresh up to 512 descriptors with no remote trust needed). Display names default from the repo/folder and rename inline.
- All entries (enabled or not) validate live and must be valid before saving. **Refresh versions** bypasses the disk cache; the GitHub client caches HTTP responses for 5 minutes up to 64 MiB in memory.
- **Version** popups portal outside the scrolling pane, flip when near the bottom, stay inside the viewport, ignore presses on their own background/scrollbar, close when the field scrolls out of view or loses focus, re-measure on resize/animation, never auto-open on focus, and keep `tabIndex={-1}` out of Tab order.
- At short heights (`max-height: 660px`), the **Save providers** bar renders in flow below the cards so it never covers **Version** or **Refresh versions**; submitting an invalid repository scrolls its validation alert into view.
- Missing trust (`kit.allowedSources`) shows **Add to trusted providers** (managed/locked policies report errors instead of overriding).

## Secrets

- Groups CLI-reported secrets by **Global (all sandboxes)**, sandbox name, or **Host only (this machine)**. Values are write-only and never appear in argv or logs.
- **Registry credentials** (`type: registry` / `host-only`) and names outside Sandy's secret-name rule are read-only with CLI terminal hints. Service secrets (`type: service`) support **Add secret**, **Set value**, and **Remove** (including `mcp:*` names with colons).
- **Add secret** comboboxes portal inside the dialog, do not auto-open on focus, close on focus leave/Tab, and mark empty-state hints as disabled/unselected options. Secret values reject line breaks; failed writes keep drafts open (30s timeout unlocks the dialog).
- Post-write re-reads never join an in-flight pre-write refresh and discard stale responses; if a write succeeds but the re-read fails, the prior list stays with a **Refresh** notice.

## Sandbox settings

- Dynamically renders every key, type, description, default, source, env var, and restart flag reported by `sbx`.
- Booleans apply immediately; strings/numbers/enums/JSON show **Apply** when modified and **Reset** only for overrides. Numeric and JSON drafts validate live (blocking invalid CLI calls). Unreadable/managed keys show the CLI error; keyless records are skipped and logged, while zero readable records reports a schema error.
- Rejected applies show inline on the affected row with the draft retained. Post-write re-reads apply the same stale-response protection as Secrets.

## Advanced (diagnostic log)

- Reads JSON Lines newest-first (300 rendered initially, **Show older entries** for more; 10 MB file cap). Toggle **All entries** / **Errors only**; details expand into keyboard-focusable previews.
- **Refresh**, **Copy log**, and **More actions** (**Copy log folder**, **Open log folder**, **Clear log** truncating in place via the shared handle). Missing files read as empty; deleted files recreate on next write.
- Redacts `settings set` values and withholds stdout on nonzero `sbx secret` / `sbx settings` exits (`(output withheld)`).

## Dependencies

- Setup status/retry, kit discovery/trust (shared with [Create](create.md)), `sbx` secret/settings commands, [Updates](updates.md), and diagnostic logging.

## Testing notes

- Run `pnpm test:properties both fuzzSettings`, `disabled`, `focus`, `secrets`, `suggestions`, and `providersLayout`.
- Cover `combobox-placement.test.tsx` at `600×480`, short-height save-bar clearance, scroll dismissal, invalid-submit alert reveal, read-only registry/unsupported rows, `mcp:*` secret names, skewed post-write re-read latencies, inline setting errors, and log redaction/clearing.
- Run `cargo test --all-targets` in `src-tauri` for tolerant CLI parsing, redaction, stdout withholding, trust merging, and atomic log handling.
