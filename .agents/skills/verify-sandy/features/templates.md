# Templates

Templates are reusable environment definitions saved on the computer. The page lists readable templates, opens a detail pane with the saved YAML, launches a new or existing sandbox from the template in a full-height launch pane, edits the template in the Create wizard, and deletes it after confirmation.

## Sub-features

- `templates-mcp` — names in details and new launches, with existing attachments preserved on resume.

- `templates-browse` — the list shows name, agent, kit version (or `Local file`), and workspace; the count matches readable templates.
- `templates-local-file` — **Add local file** links an existing local `sbxenv.yaml` into the library without copying or editing it, hides **Edit**, keeps unchanged relative workspace paths untouched on launch, and **Remove** removes only the library record while leaving the local file on disk.
- `templates-inspect` — a row opens a pane with header badges, live overview card (workspace, MCP servers, kits, template file path, and section chips), **Advanced** (slide-over `sbxenv.yaml` editor sidebar), **Launch**, **Edit** (managed templates with wizard metadata), and **Delete** (or **Remove** for linked local files). A long name truncates to one line in the pinned header with the full name on hover.
- `templates-yaml-edit` — **Advanced** opens a YAML editor with autocomplete, formatting, diagnostics, quick-fixes, Back and rail navigation guards, and conflict-aware persistence via `update_template_yaml`.
- `templates-search` — search matches name, agent, workspace, and file path, with a result count and **Clear search**.
- `templates-launch-new` — a new name opens the launch pane, streams CLI output, and waits for **View sandbox** before handing the sandbox to the dashboard.
- `templates-launch-resume` — an existing name shows **Resume**, locks the workspace choices, streams startup output, and also waits for **View sandbox**.
- `templates-edit` — **Edit** opens the Create wizard in edit mode and rewrites the same file.
- `templates-delete` — **Delete** asks for confirmation, removes the saved file record, and refreshes the list.
- `templates-warnings` — unreadable-file warnings do not hide the readable templates; list and warning-check failures have separate retries.
- `templates-empty` — an empty library and a no-match search each have explanatory empty states.

## How to get to it (user POV)

- Choose **Templates** in the rail.
- Dashboard → **Create sandbox** starts a new template in the Create wizard; Templates → **Create template** does the same.
- Templates → **Launch** directly on a row, or select its name → **Launch**, **Edit**, or **Delete**.

## Driving it with Playwright

Preconditions:

- Run inside `withSandy("ready", async ({ page, capture, report }) => { ... })`; the doctor gates.
- The fixture library contains `Web app` (`claude`, `/home/user/projects/web`, with `github-cli`, `node`, and `rust` pinned to `v3.1.3`) and `Scratch` (`shell`, mountless).
- Every journey starts from a fresh reload; saves, edits, deletes, and launches are in-memory.

- **Open and inspect.** Click `await page.getByRole("button", { name: "Templates" }).click()`. Assert the count `2` and rows `Web app` and `Scratch`. Open `await page.getByRole("button", { name: /^Web app/ }).click()`. Check **Advanced**, **Launch**, **Edit**, **Delete**, and the overview card with file path. Click **Advanced** to open the right-hand `Environment YAML` sidebar with `Saved YAML for Web app`, `Valid schema`, **Format**, **Copy YAML**, and **Save YAML**. Close the sidebar, then **Back to Templates** restores focus to the row.
- **Long name in the header.** `read_template_details` always resolves the two seeded templates, so testing mode cannot open a long-named pane; the clamp is covered by `pnpm test` (`src/test/pane-head.test.tsx`, 600×480: the header keeps the short-name height and the heading keeps the full `title` and text). The same pinned header is used by Create and Launch, so a name longer than the pane never wraps in any of them.
- **Edit YAML directly.** Open `Web app`, click **Advanced**, edit the YAML to add a `ports:` mapping (or trigger overlay autocomplete with `sandboxOptions:\n  pullPolicy: `), assert `Unsaved changes` appears in the toolbar. Click **Save YAML**, assert the toast `Environment YAML saved.`, verify `update_template_yaml` is in calls, close the sidebar (confirm the overview updated), go **Back to Templates**, and reopen `Web app` → **Advanced** to confirm the saved edits persist.
- **Keyboard and navigation.** On `Scratch` → **Advanced**, fill `Saved YAML for Scratch` with `schemaVersion: "1"\nname: scratch\nagent: `. Press `Control+Space`, `ArrowUp`, then `Enter`; the highlighted `shell` must be inserted. Append `\nworkspace: ./web-app\nmounts:\n  /cache: ./cache\n`. Close the drawer and click **Settings** → **Keep editing**. Verify the draft, close again and click **Settings** → **Save & leave**. Verify `update_template_yaml`, return to Templates, and reopen `scratch`. Expect `Custom YAML`, no wizard **Edit**, and **Launch** enabled. Click **Launch** and check `./cache` is listed and **Launch sandbox** enabled. Check **Run without a workspace (mountless)** and verify the kit folder disappears.
- **Search.** Fill `Search templates` with `scratch`: `await page.getByRole("searchbox", { name: "Search templates" }).fill("scratch")`. Only `Scratch` remains and the status reads `Showing 1 of 2 templates`. Clear the field with `.fill("")`; both rows return. Fill `missing` instead to see `No matching templates` with **Clear search**; that button appears only when there are no matches.
- **Launch a new sandbox.** Choose `await page.getByRole("button",{name:"Launch Web app"}).click()` from the list. The launch pane replaces the list with a **Back to Templates** header. Assert the `Sandbox name` input starts at `Web-app` and `notion` is listed. Use `await page.getByRole("textbox", { name: /Sandbox name/ }).fill("web-verify")`. Keep the workspace and click **Launch sandbox**. The form gives way to the `Launch console output` log and the pane header reads `Sandbox launched` with `web-verify is ready in your sandboxes.` Click **View sandbox**, wait for `await page.getByRole("button", {name:"Stop using notion"}).waitFor()` and verify `launch_template` and `inspect_sandbox_mcp`.
- **Check MCP resume.** First remove `notion` from `web` using **Stop using notion** on the dashboard. Resume `web` as below. The launch pane hides the new-sandbox server list and the dashboard still shows `No servers added.` after resume.
- **Resume an existing sandbox.** Open `Web app` → **Launch**. Use `await page.getByRole("textbox", { name: /Sandbox name/ }).fill("web")`. Wait for `Resume web` to replace the workspace controls. Click **Resume sandbox**; the pane stays open with `Sandbox resumed` and `web is running again.` plus startup console lines. Click **View sandbox**; the dashboard selects `web` and calls contain `launch_template`.
- **Launch failure.** Navigate with `{ "launch_template": { "error": "Environment creation failed. Launch file retained at /tmp/launch.yaml." } }`, open `Web app` → **Launch**, and click **Launch sandbox**. The alert `Couldn’t launch this sandbox.` appears, the pane header reads `Launch failed`, and the `Launch console output` log stays in the pane with the no-output message; **Retry launch** is available.
- **Edit in place.** Open `Web app` and click `await page.getByRole("button", { name: "Edit", exact: true }).click()`. The wizard starts on **Choose tools** with the selected mixins visible alongside the catalog. Click the first **Update to v4.0.0** and check that `Node.js / PNPM` stays at `v3.1.3`. Click **Choose MCP servers**, then **Review template**, fill `Template name` with `web-updated`, and click **Update template**. The finished panel reads `Template updated` with the same file path; calls contain `update_template`. Close the wizard and go **Back to Templates** to check `web-updated`.
- **Add and remove a local environment file.** Click `await page.getByRole("button", { name: "Add local file" }).click()`. Assert the toast `Added local-app from local file.` and the `local-app` row showing `Local file` and `./app`, with calls containing `pick_local_template_file` and `add_local_template`. Open `local-app`: assert `Local file` badge, no **Edit** button, and **Remove** instead of **Delete**. Click **Launch** → **Launch sandbox** and verify `launch_template` succeeds without modifying the relative workspace. Click **Close** to return to the detail pane, click **Remove**, assert `Remove local-app?` says the local file stays untouched on disk, and click **Remove from library**.
- **Delete.** Open `Scratch` → **Delete**. Assert the dialog `Delete Scratch?` names the saved file path. Click **Delete template**: `await page.getByRole("dialog").getByRole("button", { name: "Delete template" }).click()`. The pane closes, the row disappears, the count drops to 1, and calls contain `delete_template`.
- **Empty library.** In a `withSandy("ready", ...)` callback, navigate with the hash override `{ "list_templates": { "result": [] } }`, then open Templates. Assert `A starting point worth keeping` and **Create template**; there are no rows.
- **Warnings.** Navigate with `{ "template_warnings": { "result": ["/home/user/.local/share/sandy/templates/broken.yaml: invalid YAML"] } }` and open Templates; the `Template file warnings (1)` details are open and both readable rows are still present.
- **List error.** Navigate with `{ "list_templates": { "error": "permission denied" } }`. The alert `Couldn’t load saved templates.` has **Try again** and no rows. A separate `{ "template_warnings": { "error": "unreadable" } }` shows `Couldn’t check template file warnings.`
- **Proof.** Use `capture("templates-launched")` or `capture("templates-deleted")`, set `report.action` and `report.expected`, and attach the relevant ARIA snapshot. `report.calls` must contain `launch_template` or `delete_template`.

## Gotchas

- Only **View sandbox** navigates to the dashboard. **Back to Templates** or **Close** keeps you in Templates and preserves the list row or open detail pane you launched from. In testing mode intermediate launch phases can be too fast to read, but the final console lines remain.
- The console keeps earlier attempts above a retry. Assert at least one line from each attempt after a failure, rather than expecting the log to reset.
- A wizard **Update & launch** from a template with mixins opens on the mixins step, not the agent step. Templates without mixins still open on the agent step.
- The resume banner appears after an asynchronous `sandboxes` read. Wait for `Resume web`; do not type the workspace while the banner may still be pending.
- Deleting a template does not delete sandboxes already launched from it. The dialog copy says so; do not assert otherwise.
- A custom save path is optional; with the fixture library, leave it blank so the mock chooses its managed path.
- An explicit mountless launch removes the primary workspace and any additional workspaces; omitting the workspace override keeps the template's mounts when it has a main workspace. A template with additional workspaces but no primary workspace is refused at launch until mountless is chosen, and the Create wizard blocks saving that shape. The fixture templates have one primary or no mounts, so exercise the additional-workspace cases through the launch pane component tests.
- `Scratch` is mountless, so its launch pane shows no workspace field and no mountless checkbox and submits no workspace. A workspace override against a template without a primary workspace is refused by the backend rather than silently ignored.
- `list_templates` and `template_warnings` load independently. A failure in one must not hide the other's content or its own retry.
- A reload restores both seeded templates and discards deletes and edits.
