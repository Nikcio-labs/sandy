# Create

Create is the guided wizard for assembling a sandbox: choose providers, pick an agent or workload, add compatible mixins and inputs, optionally select registered MCP servers, then name the project and save it as a reusable template or launch it immediately. The same wizard edits existing templates.

## Sub-features

- `create-open` — Dashboard **Create sandbox** and Templates **Create template** open the modal; Templates **Edit** opens it in edit mode.
- `create-discover` — the **Providers** step lists the saved providers with toggles defaulting to Settings; **Next** discovers the selected sources, and each row's **Fetch fresh kits** bypasses the cache for that provider only.
- `create-agent` — agents and workloads are listed in one searchable choice grid, led by the built-in shell workload marked **Recommended** with a hover/focus info icon; choosing one continues to mixins.
- `create-mixins` — only compatible mixins are offered; selected mixins apply in order and expose their inputs.
- `create-inputs` — required inputs, defaults, and declared choices are validated before project details.
- `create-project` — name, project folder or no-folder mode, optional save path, and the user-facing review are checked; exact kit references and the file preview are collapsed under **Technical details**.
- `create-mcp` — an optional multi-select of registrations from **MCP servers**; selected names appear in the review and are saved by registration name.
- `create-save` — **Save template** shows the saved file with YAML collapsed under **Show saved YAML**; **Save & launch** persists before launching and keeps the live CLI console above the YAML until **View sandbox** or another explicit action.
- `create-edit` — edit mode prefills the saved environment and MCP servers and rewrites the same file with **Update template**; an unavailable saved server stays selected until it is removed.
- `create-guards` — in-flight actions lock controls; missing discovery redirects to the Providers step; closing discards unpersisted wizard state.

## How to get to it (user POV)

- Dashboard → **Create sandbox**.
- Templates → **Create template**.
- Templates → a template → **Edit**.
- The wizard is a modal over the page the user came from.

## Driving it with Playwright

Preconditions:

- Run inside `withSandy("ready", async ({ page, capture, report }) => { ... })`; the doctor gates.
- The fixture catalog contains Claude Code and Codex (v2 agents), GitHub access and Node toolchain (v2 mixins), Fullstack (v3 workload), and the built-in Shell (v3 workload).
- The host MCP registrations are `notion`, `linear`, and `filesystem`; the saved `Web app` template already selects `notion`.
- Every journey starts from a fresh reload; saved templates and launched sandboxes are in-memory.

- **Open the wizard.** Click `Create sandbox`: `await page.getByRole("button", { name: "Create sandbox" }).click()`. Assert the dialog name `Create a sandbox`, the heading `Providers`, the checked provider `nikcio/docker-sandboxing`, and its **Fetch fresh kits** button. There is no `Display name`, `Version / reference`, or `Save providers` control; provider editing stays in Settings.
- **Choose providers.** The saved provider is checked by default. Clear it and assert **Next** is disabled (`await page.getByRole("checkbox", { name: /nikcio\/docker-sandboxing/ }).uncheck()`), then check it again. Optionally click **Fetch fresh kits** on the row: the button shows `Fetching…` and calls contain `discover_kits` with `refresh: true` for that provider only.
- **Trust a provider.** Navigate with `{ "trusted_sources": { "result": [] } }`; the selected row offers **Trust provider**. Click it and assert the row stops offering trust and calls contain `trust_source`. The fixture trusts `nikcio/docker-sandboxing` by default, so this control is absent in the normal journey.
- **Next.** Click `Next`: `await page.getByRole("button", { name: "Next" }).click()`. The wizard advances to `Choose an agent or workload`; calls contain `discover_kits` and do not contain `save_providers`.
- **Recommended shell.** The first option card is `shell` with the `Recommended` badge. Focus its info icon and assert the explanation mentions the most freedom to choose the exact tools: `await page.locator("label.option", { hasText: "shell" }).first().getByRole("img", { name: /most freedom/ }).focus()`. The shell option is a v3 workload, so selecting it offers only v3 mixins.
- **Choose an agent.** Click the Claude Code option card: `await page.locator("label.option", { hasText: "Claude Code" }).click()`, then click **Choose mixins**: `await page.getByRole("button", { name: "Choose mixins" }).click()`. The heading is `Add optional tools`. Click the card, not the covered radio input; a direct `.check()` is intercepted by the option body.
- **Add a mixin.** Click the `Node toolchain` option card: `await page.locator("label.option", { hasText: "Node toolchain" }).click()`. The badge reads `1 selected` and the selected-mixins list contains Node toolchain. The `NODE_VERSION` choice defaults to `22`.
- **Mix releases.** Open `Change version` under Node toolchain, `await page.getByRole("combobox", { name: "Release" }).selectOption("v1.1.0")`, then click `Apply version`. Add GitHub access. Verify Node shows v1.1.0 while GitHub access remains on v1.2.0. Calls include `provider_versions` and `discover_kits`.
- **Fill project details.** Click **Project details**: `await page.getByRole("button", { name: "Project details" }).click()`. The heading is `Bring your project`. Fill `Name` with `verify-app` and check `Start without a project folder`: `await page.getByRole("textbox", { name: "Name" }).fill("verify-app")` and `await page.getByRole("checkbox", { name: "Start without a project folder" }).check()`. Open `Technical details` (`await page.locator("summary", { hasText: "Technical details" }).click()`); the file preview omits `workspace`.
- **Select MCP servers.** On the review step, `MCP servers` lists `notion`, `linear`, and `filesystem` with `0 selected`. Click the `notion` card: `await page.locator("label.option", { hasText: "notion" }).click()`. The badge reads `1 selected`, the **What you'll get** row reads `notion`, and **Technical details** contains an `sbx mcp load` post-create command. The checkbox input is hidden by the card; click the card, not `.check()`.
- **Save the template.** Click **Save template**: `await page.getByRole("button", { name: "Save template" }).click()`. Wait for the `Template saved` panel and the real managed file path; the YAML is collapsed under **Show saved YAML**. Open it and assert the saved YAML contains the `notion` load command. Calls contain `save_template`. Close with **Done**, open Templates, and assert a `verify-app` row; open it and assert the detail row `MCP servers` reads `notion`.
- **Save and launch.** Repeat Next → Claude Code → Node toolchain → **Project details**, name it `verify-launch`, choose mountless, and click **Save & launch**: `await page.getByRole("button", { name: "Save & launch" }).click()`. Wait for the `Sandbox launched` panel, the `Launch console output` log, and calls containing both `save_template` and `launch_template`. The panel stays open; click **View sandbox** (`await page.getByRole("button", { name: "View sandbox" }).click()`) to close the wizard, show the dashboard, and select `verify-launch`.
- **Edit an existing template.** Templates → `Web app` → **Edit**. Templates without mixins open on the prefilled agent step (`Claude Code` selected); templates with mixins open directly on the mixins step. Continue with **Choose mixins** when the agent step appears, then **Project details**; the `MCP servers` section shows `notion` selected from the saved template. Change the name to `web-updated`, and click **Update template**. The panel reads `Template updated` with the original file path; calls contain `update_template`. After **Done**, the Templates row shows the new name and the detail pane still lists `notion`.
- **Update and launch.** From an edited template, click **Update & launch**: the panel stays open with the `Launch console output` log. A failure keeps the log and offers **Retry launch**; a retry appends to the same console. **View sandbox** is the explicit handoff.
- **Remove an unavailable server.** Remove `notion` from the **MCP servers** page, then edit `Web app`. On the review step the `notion` card stays selected and reads `Not registered on this computer`. Click the card to clear it and click **Update template**; the detail pane's `MCP servers` row reads `None`. Calls contain `read_template_details` and `update_template`.
- **No registrations.** Navigate with `{ "mcp_servers": { "result": [] } }`, open the wizard to the review step, fill `Name` and check `Start without a project folder`. The section reads `No MCP servers are registered on this computer. Add one from MCP servers to use it here.`; **Save template** stays enabled.
- **MCP list failure.** Navigate with `{ "mcp_servers": { "error": "MCP list unavailable" } }`, open the review step, and fill `Name` and mountless. The MCP section reads `Couldn’t read registered MCP servers.` with **Try again**, no wizard alert appears, and **Save template** stays enabled. Clicking **Try again** re-runs the list; restore with a reload to use the normal fixture list.
- **Discovery failure.** In a `withSandy("ready", ...)` callback, navigate with the hash override `{ "discover_kits": { "error": "GitHub rate limit" } }`, open the wizard, and click **Next**. The alert `We couldn’t complete that step.` contains the message and offers **Retry discovery**; the wizard stays on the Providers step.
- **No provider sources.** Navigate with `{ "get_providers": { "result": [] } }`. The Providers step says `No providers are set up yet. Add one in Settings → Kit providers.` and **Next** is disabled. Clearing the only provider's toggle says `All providers are turned off. Turn one on to continue.` and also disables **Next**.
- **Proof.** Use `capture("template-saved")` or `capture("sandbox-launched")`, set `report.action` and `report.expected`, and attach `report.aria = await page.getByRole("dialog").ariaSnapshot()`. `report.calls` must contain `discover_kits`, `save_template`, and `launch_template` as applicable.

## Gotchas

- Discovery never writes provider settings. Toggles and **Fetch fresh kits** only affect this wizard, and `save_providers` belongs to Settings → Kit providers only. **Trust provider** writes the sandbox's `kit.allowedSources`, not the provider configuration; disabling a provider never removes a trusted repository.
- The provider list loads asynchronously; wait for the `nikcio/docker-sandboxing` row before clicking **Next**. No version fetch or dirty provider editor is involved in Create.
- Providers that are turned off are marked `Off` and their **Fetch fresh kits** button is disabled. If all are off, **Next** stays disabled.
- Later steps cannot be opened without a catalog. Going back is allowed; trying to jump ahead sends the wizard to the Providers step.
- Use the v2 path (Claude Code plus Node toolchain) for a simple save. Fullstack is a v3 workload and no v3 mixins are in the fixture, so it is valid alone but does not exercise mixin selection.
- `Save & launch` and `Update & launch` keep the finished panel open, including after an instant success. The panel navigates and selects the sandbox only through **View sandbox**; **Done** closes without selecting.
- A save path is optional and a custom path must be outside the workspace. Choosing mountless avoids depending on a real folder and keeps the fixture self-contained.
- MCP servers are selected by clicking their `label.option` card; the checkbox is hidden and `.check()` is intercepted by the card body. A saved name that is no longer registered stays selected and removable rather than disappearing.
- The MCP list is optional. An empty result or failed `mcp_servers` read stays inside the `MCP servers` section; it must never appear as the wizard's main alert or disable saving.
- Only host registration names are saved. Removing a registration does not detach it from an already-created sandbox or change a template until the template is edited.
- The edit fixture for `Scratch` has inconsistent agent metadata; use `Web app` for edit-mode prefill. `Web app` is the template with saved MCP content.
- Reload discards the wizard, saved templates, launched sandboxes, and MCP registration changes.
