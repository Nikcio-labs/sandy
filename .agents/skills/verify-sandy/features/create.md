# Create

Create is the guided wizard for assembling a sandbox: choose kit sources, pick an agent or workload, add compatible mixins and inputs, then name the project and save it as a reusable template or launch it immediately. The same wizard edits existing templates.

## Sub-features

- `create-open` — Dashboard **Create sandbox** and Templates **Create template** open the modal; Templates **Edit** opens it in edit mode.
- `create-discover` — the provider editor saves its configuration, **Discover kits** fetches from those sources, and **Fetch fresh from sources** bypasses the cache.
- `create-agent` — agents and workloads are grouped by kit version and searchable; choosing one continues to mixins.
- `create-mixins` — only compatible mixins are offered; selected mixins apply in order and expose their inputs.
- `create-inputs` — required inputs, defaults, and declared choices are validated before project details.
- `create-project` — name, workspace or mountless, optional save path, review, and YAML preview are checked.
- `create-save` — **Save template** shows the saved file and YAML; **Save & launch** persists before launching.
- `create-edit` — edit mode prefills the saved environment and rewrites the same file with **Update template**.
- `create-guards` — in-flight actions lock controls; missing discovery redirects to the sources step; closing discards unpersisted wizard state.

## How to get to it (user POV)

- Dashboard → **Create sandbox**.
- Templates → **Create template**.
- Templates → a template → **Edit**.
- The wizard is a modal over the page the user came from.

## Driving it with Playwright

Preconditions:

- Run inside `withSandy("ready", async ({ page, capture, report }) => { ... })`; the doctor gates.
- The fixture catalog contains Claude Code and Codex (v2 agents), GitHub access and Node toolchain (v2 mixins), and Fullstack workload (v3).
- Every journey starts from a fresh reload; saved templates and launched sandboxes are in-memory.

- **Open the wizard.** Click `Create sandbox`: `await page.getByRole("button", { name: "Create sandbox" }).click()`. Assert the dialog name `Create a sandbox`, the heading `Start with your kit sources`, and the provider fieldset `nikcio/docker-sandboxing`.
- **Discover kits.** Wait for the version list to settle (the `Version / reference` select contains `v1.2.0`), then click `Discover kits`: `await page.getByRole("button", { name: "Discover kits" }).click()`. The wizard advances to `Choose an agent or workload`; calls contain `save_providers` and `discover_kits`.
- **Choose an agent.** Click the Claude Code option card: `await page.locator("label.option", { hasText: "Claude Code" }).click()`, then click **Choose mixins**: `await page.getByRole("button", { name: "Choose mixins" }).click()`. The heading is `Make it your own`. Click the card, not the covered radio input; a direct `.check()` is intercepted by the option body.
- **Add a mixin.** Click the `Node toolchain` option card: `await page.locator("label.option", { hasText: "Node toolchain" }).click()`. The badge reads `1 selected` and the selected-mixins list contains Node toolchain. The selected kits need no inputs.
- **Fill project details.** Click **Project details**: `await page.getByRole("button", { name: "Project details" }).click()`. The heading is `Bring your project`. Fill `Sandbox & template name` with `verify-app` and check `Run without a workspace (mountless)`: `await page.getByRole("textbox", { name: "Sandbox & template name" }).fill("verify-app")` and `await page.getByRole("checkbox", { name: "Run without a workspace (mountless)" }).check()`. The YAML preview omits `workspace`.
- **Save the template.** Click **Save template**: `await page.getByRole("button", { name: "Save template" }).click()`. Wait for the `Template saved` panel, the real managed file path, and `Saved template YAML`; calls contain `save_template`. Close with **Done**, open Templates, and assert a `verify-app` row.
- **Save and launch.** Repeat discovery → Claude Code → Node toolchain → **Project details**, name it `verify-launch`, choose mountless, and click **Save & launch**: `await page.getByRole("button", { name: "Save & launch" }).click()`. Wait for the `Sandbox launched` panel and calls containing both `save_template` and `launch_template`. Close with **Done** and wait for the dashboard's next five-second poll to show `verify-launch`; the wizard does not hand off a selection, so select the row yourself if the inspector should open.
- **Edit an existing template.** Templates → `Web app` → **Edit**. Wait for the prefilled agent step (`Claude Code` selected), then **Choose mixins** → **Project details**, change the name to `Web app edited`, and click **Update template**. The panel reads `Template updated` with the original file path; calls contain `update_template`. After **Done**, the Templates row shows the new name.
- **Discovery failure.** In a `withSandy("ready", ...)` callback, navigate with the hash override `{ "discover_kits": { "error": "GitHub rate limit" } }`, open the wizard, and click **Discover kits**. The alert `We couldn’t complete that step.` contains the message and offers **Retry discovery**; the wizard stays on the sources step.
- **No enabled provider.** Navigate with `{ "get_providers": { "result": [] } }`. The sources step says `No providers configured. Add a GitHub repository to get started.` and **Discover kits** is disabled.
- **Proof.** Use `capture("template-saved")` or `capture("sandbox-launched")`, set `report.action` and `report.expected`, and attach `report.aria = await page.locator("dialog").ariaSnapshot()`. `report.calls` must contain `discover_kits`, `save_template`, and `launch_template` as applicable.

## Gotchas

- Discovery saves the provider configuration before reading kits, so `save_providers` is expected even when the user did not edit a provider.
- The provider editor fetches versions on mount and may select `v1.2.0`, marking the editor dirty. Wait for that fetch before saving or discovery; a provider change invalidates an existing discovery snapshot.
- Later steps cannot be opened without a catalog. Going back is allowed; trying to jump ahead sends the wizard to the sources step.
- Use the v2 path (Claude Code plus Node toolchain) for a simple save. Fullstack is a v3 workload and no v3 mixins are in the fixture, so it is valid alone but does not exercise mixin selection.
- `Save & launch` keeps the finished panel open; it does not navigate by itself. Closing returns to the dashboard, which discovers the new row on its next poll (up to five seconds), not from the wizard response.
- A save path is optional and a custom path must be outside the workspace. Choosing mountless avoids depending on a real folder and keeps the fixture self-contained.
- The edit fixture for `Scratch` has inconsistent agent metadata; use `Web app` for edit-mode prefill.
- Reload discards the wizard, saved templates, and launched sandboxes.
