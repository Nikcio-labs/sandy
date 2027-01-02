# Create

Create is the five-step wizard for assembling a sandbox or saving/editing a reusable template. On desktop (`>= 980px` wide and `>= 661px` tall) step progression replaces the left app rail with dunes anchored below; on compact or short viewports progression moves to a horizontal top bar.

```mermaid
%% title: Create wizard flow
flowchart LR
  providers["1. Providers"] --> agent["2. Agent"]
  agent --> tools["3. Tools"]
  tools --> mcp["4. MCP servers"]
  mcp --> review["5. Review"]
  review -->|Save / Launch| launch["Secrets & Launch"]
```

## Steps

### 1. Providers

- Lists GitHub repositories and local folders configured in **Settings → Kit providers**, initialized from each provider's saved enabled state. Toggling here affects only this wizard.
- **Enablement ≠ launch trust.** Selected GitHub providers missing from `kit.allowedSources` show **Trust provider** (local folders never need remote trust). Trust reads run independently: pending and failed reads offer **Try again** and never report an unknown state as trusted or untrusted.
- Refresh buttons (**Fetch fresh kits** / **Rescan folder**) update only that provider. **Next** requires at least one selected provider, scans up to 512 candidate files per provider (prioritizing `spec.yaml`), adds built-in v3 workloads, and reports skipped descriptors as warnings.

### 2. Agent or workload

- Pick one agent or workload; its kit format (v2 or v3) filters compatible mixins in Step 3.
- The built-in `shell` v3 workload appears first as **Recommended** with a hover/focus info tip.
- Search matches name, description, and source; empty results offer **Clear search** or **Review providers**.

### 3. Mixins and inputs

- Responsive **Available tools** grid paired with a **Selected tools** pane (stacks above the grid on narrow/short windows). Mixins must match the agent's kit schema and cannot duplicate the agent or another mixin name.
- Newly added tools start minimized unless they declare required inputs; adding or expanding a tool minimizes the previously open card. Selected rows support drag-and-drop and arrow-key reordering.
- Each GitHub mixin has an inline release dropdown (`Local` badge for local folders). Switching releases keeps position, preserves compatible answers, keeps the card open, and transfers away removed inputs or invalid choices.
- Input values validate live against the provider's whole-value Rust `regex` pattern via `check_kit_patterns` (skipping unsupported patterns or patterns > 4 KiB). Only own stored answers are read, so prototype-member names like `constructor` or `toString` work safely.
- **Choose MCP servers** stays disabled until all required values are present and valid; **Complete required inputs** expands and focuses the first missing field.

### 4. MCP servers

- Select saved [MCP server](mcp.md) names to load via `postCreate` commands on new launches (resumes skip them).
- **Browse catalog** / **Add & select** creates host registrations immediately without leaving the wizard; failed server reads keep existing selections removable.

### 5. Review template

- **Template name**: 1–128 ASCII letters, digits, dots, underscores, or hyphens, starting with a letter or number (validated live).
- **Workspaces**: defaults to **No host workspace** (mountless). **Add main workspace** attaches `workspace` with optional **Clone mode** (`workspace.clone: true`). **Add additional workspace** adds `additionalWorkspaces` (absolute host path, optional POSIX `target`, optional **Read-only**). Docker Sandboxes requires a main workspace whenever additional workspaces exist, so saving is blocked until one is added or extras are removed.
- **Advanced drawer**: new templates can set an optional absolute **Save location** outside all workspaces (never overwrites existing files); shows a keyboard-focusable live `sbxenv.yaml` preview and pinned kit metadata. While open, wizard errors appear inside the drawer alert and focus stays trapped; closing restores the message to the stage banner.
- **Save & launch** / **Update & launch** persists first, opens **Configure secrets** when the template declares credentials for a new sandbox (see [Templates → Launching](templates.md#launching)), then shows a full-height live CLI console. If launch fails after save, the template stays saved and retry/secrets controls remain available. On success, **View sandbox** hands off to the dashboard and **Done** closes without selecting it.

## Edit mode

- Opens existing wizard-editable templates prefilled (directly on **Choose tools** when mixins exist) and updates the file in place (omitting **Save location**). Legacy pinned commits resolve to release labels when discovery matches them.
- Background discovery refreshes metadata without upgrading or dropping selections; templates with unsupported custom YAML settings must be edited in [Templates → Advanced](templates.md#editing-and-deleting).

## Descriptor safety limits

| Limit | Threshold |
| --- | --- |
| Descriptor file size | 128 KiB |
| `*` characters (all occurrences) | 32 |
| `{` / `[` flow-collection openers | 1,000 |
| Expanded YAML nodes / scalar bytes | 100,000 nodes / 512 KiB |
| Retained catalog metadata | 4 MiB per provider / 8 MiB total |
| Candidate files scanned per provider | 512 |

Kit argument names must match `sbx` schema-v2 grammar (letter/underscore, then letters, digits, underscores, or hyphens).

## Errors and guards

- One error banner handles discovery, trust, save, launch, picker, and validation failures (relocated inside **Advanced** while open).
- Mutating actions lock controls and rail navigation while in flight. Missing discovery results redirect back to Step 1. Closing before saving discards unsaved wizard state.

## Dependencies

- Kit discovery and provider storage (shared with [Settings → Kit providers](settings.md)).
- `check_kit_patterns`, template storage/validation, sandbox launcher (shared with [Templates](templates.md)), and the app shell.

## Testing notes

- Run `pnpm test:properties both fuzzCreate`, `names`, and `tools`.
- Cover provider toggles, trust states/failures, local folders, descriptor limits, unified mixin selection/reordering/version switching, prototype-member input names, live regex validation, MCP selection, workspace rules, relative save-location blocking, Advanced drawer error routing, compact `600×480` failed-launch console clearance, and edit mode prefilling.
- Run `cargo test --all-targets` in `src-tauri` for YAML limits, `workspace.clone`, `additionalWorkspaces` checks, overwrite refusal, and interpolation escaping.
