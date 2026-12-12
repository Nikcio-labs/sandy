# Templates

Templates are reusable environment definitions saved on the computer. The page lists readable templates, opens a detail pane with the saved YAML, launches a new or existing sandbox from the template, edits the template in the Create wizard, and deletes it after confirmation.

## Sub-features

- `templates-browse` — the list shows name, agent, kit version, and workspace; the count matches readable templates.
- `templates-inspect` — a row opens a pane with badges, workspace, file path, saved YAML, and **Launch**, **Edit**, and **Delete**.
- `templates-search` — search matches name, agent, workspace, and file path, with a result count and **Clear search**.
- `templates-launch-new` — a new name starts a launch, streams CLI output, and waits for **View sandbox** before handing the sandbox to the dashboard.
- `templates-launch-resume` — an existing name shows **Resume**, locks the workspace choices, streams startup output, and also waits for **View sandbox**.
- `templates-edit` — **Edit** opens the Create wizard in edit mode and rewrites the same file.
- `templates-delete` — **Delete** asks for confirmation, removes the saved file record, and refreshes the list.
- `templates-warnings` — unreadable-file warnings do not hide the readable templates; list and warning-check failures have separate retries.
- `templates-empty` — an empty library and a no-match search each have explanatory empty states.

## How to get to it (user POV)

- Choose **Templates** in the rail.
- Dashboard → **Create sandbox** starts a new template in the Create wizard; Templates → **Create template** does the same.
- Templates → a row → **Launch**, **Edit**, or **Delete**.

## Driving it with Playwright

Preconditions:

- Run inside `withSandy("ready", async ({ page, capture, report }) => { ... })`; the doctor gates.
- The fixture library contains `Web app` (Claude Code, `/home/user/projects/web`) and `Scratch` (mountless).
- Every journey starts from a fresh reload; saves, edits, deletes, and launches are in-memory.

- **Open and inspect.** Click the rail: `await page.getByRole("button", { name: "Templates" }).click()`. Assert the heading `Templates`, the count `2`, and rows `Web app` and `Scratch`. Open `Web app`: `await page.getByRole("button", { name: /Web app/ }).click()`. The pane named `Web app` shows **Launch**, **Edit**, **Delete**, the path `/home/user/.local/share/sandy/templates/web-app.yaml`, and the pre `Saved YAML for Web app`.
- **Search.** Fill `Search templates` with `scratch`: `await page.getByRole("searchbox", { name: "Search templates" }).fill("scratch")`. Only `Scratch` remains and the status reads `Showing 1 of 2 templates`. Clear the field with `.fill("")`; both rows return. Fill `missing` instead to see `No matching templates` with **Clear search**; that button appears only when there are no matches.
- **Launch a new sandbox.** Open `Web app` → **Launch**. Assert the dialog `Launch Web app` and the `Sandbox name` input prefilled with `Web app`. Replace it with `web-verify`: `await page.getByRole("textbox", { name: "Sandbox name" }).fill("web-verify")`. Keep the workspace. Click **Launch sandbox**: `await page.getByRole("button", { name: "Launch sandbox" }).click()`. The dialog stays open with `Launched web-verify` and the `Launch console output` log; the dashboard is not shown yet. Click **View sandbox**: `await page.getByRole("button", { name: "View sandbox" }).click()`. The dialog closes, the dashboard appears with a selected `web-verify` row, and calls contain `launch_template`.
- **Resume an existing sandbox.** Relaunch `Web app` and fill `Sandbox name` with `web`: `await page.getByRole("textbox", { name: "Sandbox name" }).fill("web")`. Wait for the banner `Resume web`; the mountless checkbox and workspace input are disabled. Click **Launch sandbox**; the dialog stays open with `Resumed web` and startup console lines. Click **View sandbox**; the dashboard selects `web` and calls contain `launch_template`. The workflow proves a resume, not a new environment.
- **Launch failure.** Navigate with `{ "launch_template": { "error": "Environment creation failed. Launch file retained at /tmp/launch.yaml." } }`, open `Web app` → **Launch**, and click **Launch sandbox**. The alert `Couldn’t launch this sandbox.` appears and the `Launch console output` log stays in the dialog with the no-output message; **Retry launch** is available.
- **Edit in place.** Open `Web app` and click **Edit**: `await page.getByRole("button", { name: "Edit", exact: true }).click()`. The dialog `Edit template` starts on **Add optional tools**. Click the first **Update to v1.2.0** and check that Node stays at v1.1.0. Click **Project details**, fill `Name` with `web-updated`, and click **Update template**. The finished panel reads `Template updated` with the same file path; calls contain `update_template`. Close the dialog and assert the Templates row now reads `web-updated`.
- **Delete.** Open `Scratch` → **Delete**. Assert the dialog `Delete Scratch?` names the saved file path. Click **Delete template**: `await page.getByRole("dialog").getByRole("button", { name: "Delete template" }).click()`. The pane closes, the row disappears, the count drops to 1, and calls contain `delete_template`.
- **Empty library.** In a `withSandy("ready", ...)` callback, navigate with the hash override `{ "list_templates": { "result": [] } }`, then open Templates. Assert `A starting point worth keeping` and **Create template**; there are no rows.
- **Warnings.** Navigate with `{ "template_warnings": { "result": ["/home/user/.local/share/sandy/templates/broken.yaml: invalid YAML"] } }` and open Templates; the `Template file warnings (1)` details are open and both readable rows are still present.
- **List error.** Navigate with `{ "list_templates": { "error": "permission denied" } }`. The alert `Couldn’t load saved templates.` has **Try again** and no rows. A separate `{ "template_warnings": { "error": "unreadable" } }` shows `Couldn’t check template file warnings.`
- **Proof.** Use `capture("templates-launched")` or `capture("templates-deleted")`, set `report.action` and `report.expected`, and attach the relevant ARIA snapshot. `report.calls` must contain `launch_template` or `delete_template`.

## Gotchas

- Launch success no longer navigates by itself. The dialog stays open with its console and **View sandbox** button; only that handoff (or closing the dialog) reaches the dashboard. The workflow reports phases synchronously in testing mode, so intermediate phase text can be too fast to read even though the final console lines remain.
- The console keeps earlier attempts above a retry. Assert at least one line from each attempt after a failure, rather than expecting the log to reset.
- A wizard **Update & launch** from a template with mixins opens on the mixins step, not the agent step. Templates without mixins still open on the agent step.
- The resume banner appears after an asynchronous `sandboxes` read. Wait for `Resume web`; do not type the workspace while the banner may still be pending.
- The fixture `Scratch` row reports agent `shell`, while its saved details expose the catalog's Claude Code agent. Do not use `Scratch` to assert edit-mode agent prefill; use `Web app`.
- Deleting a template does not delete sandboxes already launched from it. The dialog copy says so; do not assert otherwise.
- A custom save path is optional; with the fixture library, leave it blank so the mock chooses its managed path.
- `list_templates` and `template_warnings` load independently. A failure in one must not hide the other's content or its own retry.
- A reload restores both seeded templates and discards deletes and edits.
