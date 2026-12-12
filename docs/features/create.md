# Create

Create is the guided flow for assembling a sandbox: choose kit sources, pick an agent or workload, add compatible mixins and their inputs, then name the project and decide where its workspace lives. The same flow saves reusable templates and edits existing ones.

The wizard opens as a wide modal over the page the user came from. **Create sandbox** from the dashboard or **Create template** from Templates starts a new template; **Edit** on a saved template starts the same wizard in edit mode.

## Step 1: Kit sources

- The provider editor is the same one Settings → Kit providers uses. Only GitHub repository providers are supported.
- Save provider edits in the editor before discovery. **Discover kits** persists that configuration (including defaults) and reuses a disk snapshot for the same sources. **Fetch fresh from sources** bypasses that snapshot; the GitHub client can still reuse successful responses for five minutes.
- **Discover kits** requires an enabled provider. Discovery adds built-in v3 workloads alongside provider kits and warns about unreadable repositories, truncated trees and skipped descriptors. It examines up to 512 candidate files per repository, prioritizing `spec.yaml`.
- A descriptor is refused before YAML expansion when it exceeds 128 KiB or contains more than 32 `*` characters. Every `*` counts, including glob examples in descriptions, because context-sensitive counting could be bypassed by quotes in ordinary text. An accepted descriptor is also capped at 100,000 expanded YAML nodes and 8 MiB of expanded scalar text, so nested anchors cannot multiply a small document into a huge allocation. These limits are far above real kit manifests. A rejected file that otherwise looks like a kit is reported as a discovery warning and skipped.
- The wizard filters the discovery result before showing it: entries with incomplete metadata, unsupported kinds, or duplicate IDs are excluded and the count is reported in the discovery notes.
- If provider settings change after a discovery, the snapshot is invalidated and the wizard returns to this step. In edit mode the template ID is kept, but the kits must be selected again and saved to update the same template. Merely remounting the editor with unchanged values must not reset progress.

## Step 2: Agent or workload

- Choices are grouped into Kit v2 agents and Kit v3 workloads. The base selection is one agent or workload.
- Search matches name, description, and source.
- Empty results offer **Clear search** or **Review providers** instead of a dead end.
- The review sidebar updates as the environment is assembled.

## Step 3: Mixins and inputs

- Only compatible mixins are offered: same kit schema version, kind `mixin`, and either no required agent or one matching the selected agent. Kit names must be unique, so a mixin with the same name as the selected agent or another mixin is disabled.
- Mixins are optional and are applied in the order they were selected; the selected-mixins list allows removing one. A duplicate name is prevented rather than silently overwriting.
- Each selected kit can declare inputs. Required inputs must have a value, and a value must be one of the declared choices when choices exist. Defaults from kit metadata are shown and used.
- **Project details** is only reachable when all required inputs are valid.
- No compatible mixins is a valid state: the environment can use the agent or workload alone.

## Step 4: Project and review

- The name becomes the sandbox/template name and defaults to the launch name. It must start with a letter or number and use only letters, numbers, dots, underscores, and hyphens, up to 128 characters.
- A workspace is required unless **Run without a workspace (mountless)** is checked. A mountless sandbox has no host folder at all; files stay inside the sandbox and are removed with it.
- A normal workspace must be an existing absolute folder. The folder picker is a convenience; the value is validated again by the backend.
- The save file location is optional and only offered for new templates. Blank means Sandy's managed template storage, outside the workspace. A custom path must be absolute, its directory must exist, and it must be outside the selected workspace. Existing files are never overwritten.
- The YAML preview reflects the current form and kit arguments, but the saved file's actual content and final path are authoritative and appear after saving.
- **Save template** persists the template and shows a finished panel with the real file, YAML, and a **Launch sandbox** action. **Save & launch** persists first, then launches and hands the new sandbox to the dashboard.
- Editing shows **Update template** and **Update & launch** instead and rewrites the existing file in place; the file location never moves. The YAML preview still cannot be saved to a different location while editing.
- If saving succeeds but launching fails, the template remains saved and the error says so. The launch can be retried without saving again.

Provider edits made during discovery are persisted even if the user later cancels, because discovery must save the configuration it read. Kit selections and project details are not persisted until the template is saved.

## Edit mode

- Opening an existing template prefills its saved agent, mixins, kit arguments, name, workspace, and mountless choice.
- The saved kit metadata is immediately usable while a background discovery refreshes the catalog. If discovery fails, the saved kits remain editable and the failure is shown as a discovery warning.
- Background discovery keeps the saved kits available even if a provider has moved on. An explicit rediscovery keeps selections with the same source, remaps their inputs to the returned IDs and drops selections no longer present. A different pinned commit is a different source.
- Provider changes still require a fresh discovery, as described above.

## Errors and guards

- The wizard surfaces discovery, save, launch, folder-picker, and validation errors in one banner. Step 1 offers **Retry discovery**.
- Mutating actions are locked while one is in flight; controls are disabled and the rail is blocked from navigating.
- Missing discovery results cannot show later steps. Returning to a later step without a catalog sends the user back to provider discovery.
- Closing before saving discards the wizard's selections; nothing is written except any provider configuration that discovery persisted.

## Dependencies

- Kit discovery and provider storage, shared with Settings → Kit providers.
- Template storage and validation, including managed and custom save locations.
- Sandbox launch, which is the same behavior Templates uses.
- The app shell, which owns the modal and navigates to the dashboard after a successful launch.

## Testing notes

- Accessibility scans cover the wizard's first step, agent choice, mixin selection, and review step with fixtures.
- Fixture-driven tests should cover: no enabled provider, cached discovery vs fresh discovery, a discovery warning, incompatible mixins hidden, a duplicate mixin name disabled, a required input missing, mountless vs workspace validation, save without launch, launch failure after save followed by retry, and edit mode prefilling.
- Backend tests cover kit version mixing, required agents, duplicate names, argument validation, custom paths outside the workspace, refusing overwrites, in-place updates, mountless saves and launches, and interpolation escaping. Descriptor tests cover the size and asterisk limits, including a 20,000-alias document that must be refused without expansion and quote/block-scalar bypass payloads. Run `cargo test --all-targets` from `src-tauri`.
