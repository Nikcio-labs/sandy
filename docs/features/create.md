# Create

Create is the guided flow for assembling a sandbox: choose your providers, pick an agent or workload, add optional tools (mixins), then name the project and decide where its files live. The same flow saves reusable templates and edits existing ones.

The wizard opens as a wide modal over the page the user came from. **Create sandbox** from the dashboard or **Create template** from Templates starts a new template; **Edit** on a saved template starts the same wizard in edit mode.

## Step 1: Providers

- The list shows every GitHub provider configured in **Settings → Kit providers**. Each row starts from the enabled state saved in Settings. A toggle only affects this wizard: turning a provider off leaves its kits out of the template, and turning on a provider that is off in Settings includes it for this template without writing the saved configuration.
- If a selected provider's repository is missing from the sandbox's trusted providers (`kit.allowedSources`), the row offers **Trust provider**. Trusting adds the repository to that list so templates using its kits can launch; disabling a provider never removes a trusted entry. Provider enablement and launch trust are separate.
- **Fetch fresh kits** on a row fetches that provider's kits from GitHub, replacing only that source's kits in the wizard. The other selected providers keep their existing results. The button is unavailable for a provider that is turned off.
- **Next** discovers the selected providers and opens the agent step. It requires at least one selected provider and reuses the last result for the same selection. Discovery adds built-in v3 workloads alongside provider kits and warns about unreadable repositories, truncated trees and skipped descriptors. It examines up to 512 candidate files per repository, prioritizing `spec.yaml`.
- If the provider list cannot be loaded, retry from the error banner. Add, remove, enable or change sources and their default versions in **Settings → Kit providers**.
- A descriptor is refused before YAML expansion when it exceeds 128 KiB, contains more than 32 `*` characters, or contains more than 1,000 `{` or `[` flow-collection openers. Every `*` and opener counts, including glob examples in descriptions, comments, and quoted text, because context-sensitive counting could be bypassed by quotes in ordinary text. The opener limit stops a single line of nested flow mappings or sequences from making the YAML tokenizer's work grow quadratically with nesting depth. An accepted descriptor is also capped at 100,000 expanded YAML nodes and 8 MiB of expanded scalar text, so nested anchors cannot multiply a small document into a huge allocation. These limits are far above real kit manifests. A rejected file that otherwise looks like a kit is reported as a discovery warning and skipped.
- The wizard filters the discovery result before showing it: entries with incomplete metadata, unsupported kinds, or duplicate IDs are excluded and the count is reported in the discovery notes.

## Step 2: Agent or workload

- Choose one agent or workload. Sandy uses its kit format to show compatible tools in the next step.
- The built-in `shell` workload is listed first and marked **Recommended**. It leaves the choice of tools open, which gives the most freedom to pick exactly what the environment should contain. The info icon explains this on hover or keyboard focus. Shell is otherwise an ordinary v3 workload: it combines with v3 mixins and is saved like any other selection.
- Search matches name, description, and source.
- Empty results offer **Clear search** or **Review providers**.
- The review sidebar updates as the environment is assembled.

## Step 3: Mixins and inputs

- Only compatible mixins are offered: same kit schema version, kind `mixin`, and either no required agent or one matching the selected agent. Kit names must be unique, so a mixin with the same name as the selected agent or another mixin is disabled.
- Mixins are optional and are applied in the order they were selected; the selected-mixins list allows removing one. A duplicate name is prevented rather than silently overwriting.
- Each mixin can use a different release from the same provider. For example, choose Node from v1.1.0 and GitHub access from v1.2.0. These release labels are independent of the kit format (v2 or v3), which must match the agent.
- Changing a version looks for the same provider, repository, directory and mixin name. If that release is unavailable or incompatible, keep the current selection. The label helps identify a release; the commit in the source is authoritative. An older template without a saved label shows its pinned commit until discovery resolves that same commit, then it shows the release label instead.
- A version change preserves the mixin’s position and compatible answers. Removed inputs and unavailable choices are discarded. Review the new defaults and complete any new required fields before continuing.
- Each selected kit can declare inputs. Required inputs must have a value, and a value must be one of the declared choices when choices exist. Defaults from kit metadata are shown and used.
- **Project details** is only reachable when all required inputs are valid.
- No compatible mixins is a valid state: the environment can use the agent or workload alone.

## Step 4: Project and review

- The name becomes the sandbox/template name and defaults to the launch name. It must start with a letter or number and use only letters, numbers, dots, underscores, and hyphens, up to 128 characters.
- A workspace is required unless **Start without a project folder** is checked. A mountless sandbox has no host folder at all; files stay inside the sandbox and are removed with it.
- A normal workspace must be an existing absolute folder. The folder picker is a convenience; the value is validated again by the backend.
- The save file location is optional and only offered for new templates. Blank means Sandy's managed template storage, outside the workspace. A custom path must be absolute, its directory must exist, and it must be outside the selected workspace. Existing files are never overwritten.
- **MCP servers** is an optional multi-select of the registrations listed on **MCP servers**. Selecting one records its host registration name only; credentials and server definitions stay with the host registration. A new sandbox loads each name after creation, while a resumed sandbox keeps the servers it already has.
- No registrations is a normal state: the step says none are registered and saving continues. If the registration list cannot be read, saved selections stay visible and removable, the section offers **Try again**, and the failure never blocks saving or launching.
- The YAML preview reflects the current form, kit arguments, and the `lifecycle.postCreate` commands that load selected MCP servers by name. The saved file's actual content and final path are authoritative and appear after saving.
- **Save template** persists the template and shows a finished panel with the real file, collapsed YAML, and a **Launch sandbox** action. **Save & launch** persists first, then launches and keeps the panel open with the live CLI console and a **View sandbox** handoff.
- Editing shows **Update template** and **Update & launch** instead and rewrites the existing file in place; the file location never moves. The YAML preview still cannot be saved to a different location while editing.
- The launch console sits above the saved YAML and stays visible while launching, after a failure, and after success. A retry keeps the failed attempt's output above the new attempt. The YAML is collapsed under **Show saved YAML** to keep the launch result readable.
- If saving succeeds but launching fails, the template remains saved and the error says so. The launch can be retried without saving again.
- A successful launch does not close the wizard or navigate: **View sandbox** hands the sandbox to the dashboard, while **Done** closes the panel without selecting it.

## Edit mode

- Opening an existing template prefills its saved agent, mixins, kit arguments, name, workspace, mountless choice, and selected MCP servers. Templates with mixins open directly on the mixins step. Go back to change the agent.
- Each selected tool shows its saved release. A template saved without a release label shows the short pinned commit; discovery replaces that with the release label when the configured source resolves to the same commit.
- A saved MCP name whose registration no longer exists stays selected and is marked **Not registered on this computer**. Unchecking it removes the name; keeping it preserves the name when the template is updated. This is how a template is cleaned up after a registration is deleted.
- The saved kit metadata is immediately usable while a background discovery refreshes the catalog. If discovery fails, the saved kits remain editable and the failure is shown as a discovery warning.
- Discovery, including a manual refresh, never upgrades or drops a selection. To update a single tool, change its release and choose **Project details → Update template**. The other tools and agent keep their exact sources. Existing sandboxes keep their original tools; launch with a new name to use the update.

## Errors and guards

- The wizard surfaces discovery, trust, save, launch, folder-picker, and validation errors in one banner. Step 1 offers **Retry discovery**. The optional MCP registration list reports its own failure inline instead, so it cannot hide or block the rest of the review step.
- Mutating actions are locked while one is in flight; controls are disabled and the rail is blocked from navigating.
- Missing discovery results cannot show later steps. Returning to a later step without a catalog sends the user back to provider discovery.
- Closing before saving discards the wizard's selections. A failed template read cannot be saved over the original.

## Dependencies

- Kit discovery and provider storage, shared with Settings → Kit providers.
- The host MCP registration list on **MCP servers**. Only registration names are saved; the CLI resolves each name and its stored credentials when a new sandbox starts.
- Template storage and validation, including managed and custom save locations.
- Sandbox launch, which is the same behavior Templates uses.
- The app shell, which owns the modal and navigates to the dashboard when the finished panel's **View sandbox** hands off a launched sandbox.

## Testing notes

- Accessibility scans cover the wizard's first step, agent choice, mixin selection, and review step with fixtures. Save two tools from different releases of one provider, reopen the template, update one, and verify only its pinned source changes in the saved YAML.
- Fixture-driven tests should cover: no selected provider, provider toggles starting from Settings, per-provider fresh kits, a missing trusted provider and the trust action, a discovery warning, incompatible mixins hidden, a duplicate mixin name disabled, a required input missing, mountless vs workspace validation, save without launch, launch failure after save followed by retry with retained console output, success that waits for **View sandbox**, the console appearing above collapsed YAML, edit mode prefilling (including templates with mixins opening on the mixins step), and a legacy template whose pinned commit gains a release label from discovery.
- MCP cases should cover: selecting several registrations and finding the names in the review summary and saved details, editing a template with saved names selected, removing a name whose registration no longer exists, a template with no saved names, an empty registration list, a failed list read with **Try again** that still allows saving, and a save and update carrying the exact `mcpServers` array (including an empty one).
- Backend tests cover kit version mixing, required agents, duplicate names, argument validation, custom paths outside the workspace, refusing overwrites, in-place updates, mountless saves and launches, interpolation escaping, and the MCP lifecycle hook that loads registered names (including duplicate and invalid names). Descriptor tests cover the size, asterisk, and flow-opener limits, including a 20,000-alias document that must be refused without expansion, a 26,214-level single-line flow document that must be refused before tokenization, the exact opener boundary, and quote/comment/block-scalar bypass payloads. Run `cargo test --all-targets` from `src-tauri`.
