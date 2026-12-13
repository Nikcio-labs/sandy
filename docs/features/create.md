# Create

Create is the guided flow for assembling a sandbox: choose your providers, pick an agent or workload, add optional tools (mixins), then name the project and decide where its files live. The same flow saves reusable templates and edits existing ones.

The wizard opens as a frameless full-height pane inside the main content area, placing its back navigation, title, and environment summary in the top title bar alongside the minimal window controls. **Create sandbox** from the dashboard or **Create template** from Templates starts a new template; **Edit** on a saved template starts the same wizard in edit mode. On non-compact viewports (`>= 980px` wide and `>= 661px` tall), the wizard takes over the left app rail completely with its vertical step progression at the top and the sunrise dunes graphic anchored at the bottom (returning to the app rail once saved); on compact or short viewports, the app rail stays compact and step progression moves to a horizontal bar across the top of the pane below the title bar.

## Step 1: Providers

- The list shows every GitHub provider configured in **Settings → Kit providers**. Each row starts from the enabled state saved in Settings. A toggle only affects this wizard: turning a provider off leaves its kits out of the template, and turning on a provider that is off in Settings includes it for this template without writing the saved configuration.
- If a selected provider's repository is missing from the sandbox's trusted providers (`kit.allowedSources`), the row offers **Trust provider**. Trusting adds the repository to that list so templates using its kits can launch; disabling a provider never removes a trusted entry. Provider enablement and launch trust are separate.
- **Fetch fresh kits** on a row fetches that provider's kits from GitHub, replacing only that source's kits in the wizard. The other selected providers keep their existing results. The button is unavailable for a provider that is turned off.
- **Next** discovers the selected providers and opens the agent step. It requires at least one selected provider and reuses the last result for the same selection. Discovery adds built-in v3 workloads alongside provider kits and warns about unreadable repositories, truncated trees and skipped descriptors. It examines up to 512 candidate files per repository, prioritizing `spec.yaml`.
- If the provider list cannot be loaded, retry from the error banner. Add, remove, enable or change sources and their default versions in **Settings → Kit providers**.
- A descriptor is refused before YAML expansion when it exceeds 128 KiB, contains more than 32 `*` characters, or contains more than 1,000 `{` or `[` flow-collection openers. Every `*` and opener counts, including glob examples in descriptions, comments, and quoted text, because context-sensitive counting could be bypassed by quotes in ordinary text. The opener limit stops a single line of nested flow mappings or sequences from making the YAML tokenizer's work grow quadratically with nesting depth. An accepted descriptor is also capped at 100,000 expanded YAML nodes and 8 MiB of expanded scalar text, so nested anchors cannot multiply a small document into a huge allocation. These limits are far above real kit manifests. A rejected file that otherwise looks like a kit is reported as a discovery warning and skipped.
- The wizard filters the discovery result before showing it: entries with incomplete metadata, unsupported kinds, or duplicate IDs are excluded and the count is reported in the discovery notes.

## Step 2: Agent or workload

The current step scrolls independently above the pinned action bar, with step progression in the left rail on desktop and in a horizontal top bar on compact viewports. At 600 × 480, verify you can move back, review the environment and save without scrolling to find the buttons.

- Choose one agent or workload. Sandy uses its kit format to show compatible tools in the next step.
- The built-in `shell` workload is listed first and marked **Recommended**. It leaves the choice of tools open, which gives the most freedom to pick exactly what the environment should contain. The info icon explains this on hover or keyboard focus; its explanation floats above the option cards and stays on screen near the window edges. Shell is otherwise an ordinary v3 workload: it combines with v3 mixins and is saved like any other selection.
- Search matches name, description, and source.
- Empty results offer **Clear search** or **Review providers**.

## Step 3: Mixins and inputs

- Browsing and configuring tools share a single unified view: **Available tools** fills the main area as a responsive multi-column catalog of compatible mixins (same kit schema version, kind `mixin`, and either no required agent or one matching the selected agent), paired with a right-hand **Selected tools** details pane that stays compact by default and widens smoothly whenever a tool card is expanded to configure settings. On narrow or short windows, selected tools stack cleanly above the catalog.
- Kit names must be unique, so a mixin with the same name as the selected agent or another selected mixin is disabled in the catalog.
- Catalog cards and selected cards show the display name a provider declares for a mixin, such as `Node.js / PNPM`; a mixin without one shows its kit name. The kit name remains the identity: duplicate checks, identity matching, and the saved `sbxenv.yaml` keep using it, and search matches both the display name and the kit name.
- Mixins are optional and apply in selection order. Each selected mixin card contains its own inline version dropdown, trashcan remove button, single-line ellipsized settings summary when minimized, and (when it declares settings) an expandable panel containing its description and inputs. When multiple tools are selected, rows can be dragged to reorder (or reordered from the drag handle with Up/Down arrow keys).
- Newly added tools start minimized by default unless they declare required settings, and selecting any extra tool (even one with no settings of its own) minimizes whichever tool card was previously open. Expanding another tool card also minimizes the previous one. If the selected agent or workload declares inputs, a dedicated agent settings card appears above the selected mixins.
- Each mixin can use a different release from the same provider directly from the inline version dropdown next to its name. For example, choose `Node.js / PNPM` (`node`) from `v3.1.3` and `GitHub git identity` (`github-cli`) from `v4.0.0`. These release labels are independent of the kit format (v2 or v3), which must match the agent.
- Changing a version looks for the same provider, repository, directory and mixin name. If that release is unavailable or incompatible, keep the current selection. The label helps identify a release; the commit in the source is authoritative. An older template without a saved label shows its pinned commit until discovery resolves that same commit, then it shows the release label instead.
- A version change preserves the mixin’s position, keeps its card open, and transfers compatible answers. Removed inputs and unavailable choices are discarded. Review the new defaults and complete any new required fields before continuing.
- Each selected kit can declare inputs. Required inputs must have a value, and a value must be one of the declared choices when choices exist. Defaults from kit metadata are shown and used.
- **Review template** is only reachable when all required inputs are valid. When a required input is missing, the card is marked invalid and **Complete required inputs** expands and focuses the first missing field.
- No compatible mixins is a valid state: the environment can use the agent or workload alone.

## Step 4: Review template

- Review the environment, name the template and optionally add workspaces and [MCP servers](mcp.md).
- Under **MCP servers**, choose any saved registrations to load after sandbox creation. **Browse catalog** offers presets with [provider and advanced settings](mcp.md#configure-a-preset) and **Custom server** without leaving the wizard. **Add & select** saves the server on this computer immediately, even if you later cancel the wizard. It selects the name without submitting the template. Deselecting it leaves the host registration intact.
- A failed server list has its own retry. Previously selected names stay removable, including a name no longer registered on this computer. Saving is allowed; add missing servers and complete any sign-in before launching. The preview and saved file include load commands by name only. Resuming a sandbox skips them.
- **Template name** becomes the template and default sandbox launch name and validates live as you type with the same rules the backend applies to the environment name: 1–128 ASCII letters, numbers, dots, underscores, or hyphens, starting with a letter or number. Spaces are rejected live, and saving stays disabled until valid.
- **Workspaces** defaults to **No host workspace** (a mountless sandbox whose files stay inside the sandbox and are removed with it). Choose **Add main workspace** to attach a primary host folder (`workspace` in `sbxenv.yaml`) with an optional **Clone mode** toggle (`workspace.clone: true`) and an info tip explaining that changes stay isolated from the local folder. Choose **Add additional workspace** — with or without a main workspace — to mount any number of extra directories (`additionalWorkspaces`), each with a required absolute host folder, an optional absolute POSIX container mount path (`target`, without `:`), and a **Read-only** toggle (`readOnly: true`). Workspace paths and targets validate live and are validated again by the backend, which also ensures the saved template file stays outside the main workspace and every additional workspace. Saved additional workspaces stay attached when the template is launched, unless that launch explicitly chooses a mountless sandbox.
- **Advanced** opens a slide-over sidebar from the right edge of the pane containing options hidden by default:
  - **Save location** (new templates only): optional custom file path outside all mounted workspaces, or blank for Sandy's managed template storage. Existing files are never overwritten. A subtle indicator dot appears on the **Advanced** button when a custom path is set.
  - **Environment file**: live `sbxenv.yaml` preview reflecting the current name, workspaces, agent, and tools. The saved file's actual content and final path are authoritative and appear after saving.
  - **Technical details**: kit format version, environment schema version, and exact pinned kit references.
  - Pressing `Escape`, clicking the backdrop, or clicking the close button dismisses the sidebar and restores focus to **Advanced**.
- **Save template** persists the template and shows a finished panel with the real file, collapsed YAML, and a **Launch sandbox** action. **Save & launch** persists first, then switches to the focused launch screen with the status icon beside the progress or completion message, a full-bleed CLI console filling the remaining pane space, and a **View sandbox** handoff.
- Editing shows **Update template** and **Update & launch** instead and rewrites the existing file in place; the file location never moves, so **Save location** is omitted from the **Advanced** sidebar while editing.
- On the launch screen, the status header beside the icon reports each live launch phase while running, **Sandbox launched** when ready, or **Launch failed** on error. Irrelevant template metadata, file paths, and saved YAML are omitted so the console fills the available width and height and stays visible while launching, after a failure, and after success. A retry keeps the failed attempt's output above the new attempt.
- If saving succeeds but launching fails, the template remains saved and the error says so. The launch can be retried without saving again.
- A successful launch does not close the wizard or navigate: **View sandbox** hands the sandbox to the dashboard, while **Done** closes the panel without selecting it.

## Edit mode

- Opening an existing template prefills its saved agent, mixins, kit arguments, name, primary workspace (including **Clone mode**), and additional workspaces. Templates with mixins open directly on **Choose tools** with each saved tool minimized (unless a required input is missing) and showing its pinned version in the inline dropdown. Go back to change the agent.
- Each selected tool shows its saved release. A template saved without a release label shows the short pinned commit; discovery replaces that with the release label when the configured source resolves to the same commit.
- The saved kit metadata is immediately usable while a background discovery refreshes the catalog. If discovery fails, the saved kits remain editable and the failure is shown as a discovery warning.
- Discovery, including a manual refresh, never upgrades or drops a selection. To update a single tool, change its release and choose **Review template → Update template**. The other tools and agent keep their exact sources. Existing sandboxes keep their original tools; launch with a new name to use the update.

## Errors and guards

- The wizard surfaces discovery, trust, save, launch, folder-picker, and validation errors in one banner. Step 1 offers **Retry discovery**.
- Mutating actions are locked while one is in flight; controls are disabled and the rail is blocked from navigating.
- Missing discovery results cannot show later steps. Returning to a later step without a catalog sends the user back to provider discovery.
- Closing before saving discards the wizard's selections. A failed template read cannot be saved over the original.

## Dependencies

- Kit discovery and provider storage, shared with Settings → Kit providers.
- Template storage and validation, including managed and custom save locations.
- Sandbox launch, which is the same behavior Templates uses.
- The app shell, which hosts the wizard pane inside `<main>` and navigates to the dashboard when the finished panel's **View sandbox** hands off a launched sandbox.

## Testing notes

- Add a catalog server from Review, select another saved one and verify the Advanced preview contains two `postCreate` commands and no credentials. Save, edit, remove a choice and verify the updated names. Try a failed server listing and confirm existing choices remain editable.

- Accessibility scans cover the wizard's first step, agent choice, mixin selection, and review step with fixtures. Save two tools from different releases of one provider, reopen the template, update one, and verify only its pinned source changes in the saved YAML.
- Fixture-driven tests should cover: no selected provider, provider toggles starting from Settings, per-provider fresh kits, a missing trusted provider and the trust action, a discovery warning, incompatible mixins hidden, a duplicate mixin name disabled, provider display names overriding kit names while the kit name stays searchable, unified browsing and per-mixin contained settings, default-minimized tools unless required, selecting any tool (including one with no settings) minimizing open options, single-line ellipsized summaries, drag-and-drop and keyboard reordering, trashcan removal, inline version switching keeping an expanded card open, a required input missing flagged and revealed on its owning card, live template name validation, default no-workspace flow, adding main workspace (with **Clone mode** and its info tip) and additional workspaces (with or without a main workspace, including target validation and read-only), opening and closing the right-hand **Advanced** sidebar for save location and YAML/technical details, save without launch, launch failure after save followed by retry with retained console output, progress and completion messages sitting beside the icon with template metadata/YAML omitted on the launch screen, success that waits for **View sandbox**, edit mode prefilling (including templates with mixins opening on the tools step), and a legacy template whose pinned commit gains a release label from discovery.
- Backend tests cover kit version mixing, required agents, duplicate names, argument validation, `workspace.clone`, `additionalWorkspaces` validation and round-tripping, custom paths outside primary and additional workspaces, refusing overwrites, in-place updates, mountless saves and launches (an explicit mountless override drops `additionalWorkspaces`; omitting the override keeps them), and interpolation escaping. Descriptor tests cover the size, asterisk, and flow-opener limits, including a 20,000-alias document that must be refused without expansion, a 26,214-level single-line flow document that must be refused before tokenization, the exact opener boundary, and quote/comment/block-scalar bypass payloads. Run `cargo test --all-targets` from `src-tauri`.
