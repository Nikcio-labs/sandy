# Templates

Templates are reusable `sbxenv.yaml` environment definitions — either managed by Sandy or linked directly from a local file without copying or modifying it.

```mermaid
%% title: Template lifecycle
flowchart LR
  library["Templates List"] -->|Select| inspector["Inspector & YAML"]
  library -->|Launch| launch["Launch / Secrets"]
  inspector -->|Edit| wizard["Create Wizard"]
  inspector -->|Launch| launch
  launch -->|View sandbox| dash["Dashboard"]
```

## Browsing and inspector

- Lists readable templates with name, agent, format (`Kit v<n>`, `Custom YAML`, or `Local file`), and workspace summary (`mountless`, additional workspaces, or kit mounts). **Add local file** links an existing `.yaml`/`.yml` file declaring `schemaVersion: "1"` (or `1`) and `agent` (accepting one leading UTF-8 BOM, rejecting duplicates).
- Readable templates and file warnings load independently so broken files never hide valid ones. Search matches name, agent, workspaces, and path.
- Selecting a row opens the pinned-header inspector with **Back to Templates**, **Advanced**, **Edit** (managed wizard-editable templates only), **Launch**, and footer **Delete** / **Remove**. Long names truncate with a hover title. Overview chips jump straight to the matching section inside **Advanced**.
- Returning from **Launch**, **Create**, or **Edit** restores the remembered list/detail scroll offset and originating keyboard focus target (row, detail heading, or trigger).

## Advanced YAML editor

- Slides over from the right with CSP-safe highlighting (`${{ env.* }}`, `$SBX_*`), canonical **Format**, **Copy YAML**, **Revert**, **Save YAML** (`Ctrl/Cmd+S`), gutter diagnostic dots, and a floating Problems popover with quick-fixes.
- **Caret-anchored autocomplete** (`Ctrl+Space` or while typing) portals into the nearest dialog/drawer so compact viewports cannot clip it, uses constructable `CSSStyleSheet` positioning, wires `aria-controls` and `aria-activedescendant`, and scrolls options/docs independently without moving the editor. Suggestions replace the whole token under the caret and omit keys inside existing key names.
- Validation enforces the same bounds as parsing/saving (64-level nesting cap, 4 MiB file, 2,048 flow openers, 100,000 expanded alias nodes / 16 MiB expanded bytes). Unexpected analyzer errors warn without blocking saving.
- Edits internally in LF while preserving the file's original line endings (CRLF stays CRLF; lone-CR saves as LF; mixed unifies to CRLF) and leading BOM. Conflict checks compare raw disk content; saves are atomic, time out after 30s (unlocking while ignoring late results), disable **Delete** while in flight, and refuse symlinked files.
- Closing **Advanced** retains unsaved drafts (marking it with an accent dot); leaving the inspector prompts **Save & leave**, **Discard & leave**, or **Keep editing**.

## Launching and secrets

- Opens a full-height pane matching Create (pinned header, scrolling form, bottom action bar) and checks local sandboxes once on mount to detect whether a name launches fresh or resumes.
- Suggests a valid name (`<= 128` chars) and validates name/workspace live. **Run without a workspace (mountless)** drops `workspace`, `additionalWorkspaces`, and `mounts` in the launch snapshot without editing the saved template. Templates with additional workspaces but no main workspace stay blocked until mountless is chosen; mountless templates offer no workspace control and reject backend overrides.
- Linked local files launch directly via `sbx env create --force --name <name> <file>` (with a minimal workspace overlay file when overriding the primary folder, or a resolved snapshot for mountless launches), keeping relative paths anchored to the original directory.
- **Secrets step** (`1. Details → 2. Secrets`) appears when a new launch declares credentials: missing required secrets appear expanded and auto-focused (defaulting to **This sandbox**, optionally **Global**); configured secrets collapse with **Set for this sandbox** / **Rotate**; secondary optional secrets collapse when crowded. Values are saved write-only via `sbx secret set` before `sbx env create` and never written to YAML.
- Streams live CLI output in a focusable console with a 15-minute idle timeout (60-minute wall cap), 8 KiB line cap, 64 KiB diagnostic tail, ANSI/bidi stripping, and a 1,000-line ring buffer. Retries keep prior output above new lines; success stays on screen until **View sandbox** or **Close**.
- Git-hosted kits verify `kit.allowedSources` (not provider enabled switches); local kit folders/archives verify on disk without remote trust.

## Deleting

- **Delete** (managed) removes the template file and library record; **Remove** (linked local file) removes only the library record and leaves the file on disk. Existing sandboxes keep working.
- Failures keep the dialog open with retry (30s timeout unlocks it). Cancel/`Escape` restores focus to **Delete**; a successful delete/remove waits for pane close and refresh, then focuses the next/previous surviving row or **Search templates**.

## Dependencies

- Template library storage/validation, sandbox launch and resume service, [Create](create.md) wizard (shared launch screen and edit mode), app shell, and [Dashboard](dashboard.md).

## Testing notes

- Run `pnpm test:properties both fuzzTemplates`, `deletion`, `templateNavigation`, and `yamlAutocomplete`.
- Cover empty library, search, warnings, BOM/CRLF round-tripping, autocomplete token replacement and `600×480` containment, 64-level nesting cap, 30s YAML save timeout, unsaved leave guard, secrets step scoping, resume locking, mountless/additional-workspace enforcement, and delete focus return.
- Run `cargo test --all-targets` in `src-tauri` for atomic rollbacks, symlink refusal, YAML bounds, mountless snapshots, and trust checks.
