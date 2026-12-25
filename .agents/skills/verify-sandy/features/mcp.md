# MCP servers

MCP servers is the computer-wide list of Model Context Protocol servers. The page lists every server the CLI reports, adds hosted endpoints, Docker packages, and local programs, signs in to remote servers, uses a server in one running sandbox, removes saved setups, and surfaces search, empty, and refresh-failure states. A server stays on the computer until it is removed; adding or stopping it changes only the selected running sandbox.

## Sub-features

- `mcp-catalog` — search bundled presets, review provider-specific defaults or choose **Custom server**.
- `mcp-settings` — provider controls and editable launch or connection options available from both catalogs.
- `mcp-browse` — **Saved** rows show name, plain server type, and status; the header counts the saved servers.
- `mcp-search` — search matches name and status, with a result count and a no-match state that offers **Clear search**.
- `mcp-refresh` — **Refresh servers** re-reads the server list and running sandboxes; a failed read keeps the previous rows and offers **Try again**.
- `mcp-detail` — a row opens a pane with its catalog logo (when `sbx mcp inspect` matches a bundled preset) or sandbox-style avatar, status and type, the sandboxes using it, **Sign in** when needed, and **Remove server** in the header.
- `mcp-used` — **Sandboxes** lists local sandboxes that have the server, including stopped ones, with **Stop using** (trash icon) on running rows; long sandbox names truncate with the state badge and **Stop using** still inside the pane, stopped sandboxes that could not be checked are reported separately from unreadable running sandboxes, and the list refreshes after a change.
- `mcp-add-remote` — add a hosted web server, with **Sign in later** and an optional client ID under **Advanced**.
- `mcp-add-package` — add a Docker package from a manifest URL.
- `mcp-add-local` — add a local app with one argument per line, an optional folder, and hidden environment values.
- `mcp-add-validation` — name, URL, program, folder, and environment-variable problems stay in the dialog, focus the invalid field, and block the add.
- `mcp-sign-in` — **Sign in** appears only while a remote server reports **Sign-in needed**, runs the browser sign-in, and changes the status to **Ready**; **Add to sandbox** stays disabled until then.
- `mcp-use` — choose an unattached running sandbox under **Add to sandbox**, or **Stop using** it from its row in **Sandboxes**; neither action changes the saved server.
- `mcp-remove` — the confirmation names what is deleted; removing closes the pane and drops the row.
- `mcp-empty` — a list with no servers explains how to add one; a search with no matches has its own state.

## How to get to it (user POV)

- Choose **MCP servers** (the MCP logo) in the rail.
- Choose a provider or **Custom server**. From **Saved**, **Add server** returns to the catalog.
- Select a saved row to open its detail pane; **Back to MCP servers** returns to the list.
- In the list, use **Search servers** or **Refresh servers**.
- In a server's pane, use **Sign in**, choose an available sandbox under **Add to sandbox**, click **Stop using** on an attached running sandbox row, or remove the server with **Remove server**.

## Driving it with Playwright

Preconditions:

- Run inside `withSandy("ready", async ({ page, capture, report }) => { ... })`; the doctor gates.
- The fixture seeds `notion` (web server, ready), `linear` (web server, sign-in needed), and `filesystem` (local app, ready); `web` is running and `experiments` stopped.
- Every reload restores the three seeded servers and discards added or removed servers. Changes are in-memory.
- Use the region named after the server for its pane: `page.getByRole("region", { name: "notion" })`.

- **Open the catalog.** Choose `await page.getByRole("button", { name: "MCP servers", exact: true }).click()`. Verify provider logos load and **Search catalog** finds Atlassian for `Jira`. Search for `missing`, check **No matching servers**, then **Clear search**. Choose Linear and verify `linear-2` is suggested. Cancel. Choose Azure DevOps, enter `contoso` for Organization and check the command before submitting. Verify `azure-devops` appears under **Saved**. Reload for the seeded count.
- **Provider settings.** Open Linear → **Linear settings**, check **Read-only tools** and verify `/mcp/readonly`; enter a synthetic API key and verify `Authorization` stays synced under **Advanced → HTTP headers**. Datadog → **Datadog settings** → **Datadog site** → `EU1` changes the URL to `https://mcp.datadoghq.eu/v1/mcp`. In Azure DevOps, set **Organization**, open **Azure DevOps settings**, choose **Personal access token**, fill **Email** and a synthetic token, and set **Tool domains** to `wiki,work`. Verify `--authentication pat -d core wiki work` in the preview without a token, and open **Advanced** to verify `PERSONAL_ACCESS_TOKEN` appears masked in **Variables** with a show/hide eye toggle that does not steal focus. Check **Advanced** exposes **Program**, **Arguments**, **Folder** and **Variables** (kept in sync with guided settings) on each local preset.
- **Web options.** Open any web preset's **Advanced**. **Request no scopes at sign-in** disables **OAuth scopes**. **Sign in later** hides callback and no-scope options. Set **Add header** → `HTTP header name, row 1` and `HTTP header value, row 1`; verify the latter is masked. Duplicate names must block submission. Browser mode simulates registration; only the real CLI can verify secret storage and consent.
- **Local options.** In GitHub settings choose **Use browser sign-in instead of a personal access token**. The preview should show `127.0.0.1:8085:8085`. In Playwright expand **Network and permissions**, and in MongoDB expand **Connections and tools**. Check **Named connections** is masked and rejects an empty object. Check the preview includes `--readOnly` until **Read-only tools** is unchecked.
- **Local validation.** In **Custom server → Local app**, enter a relative Folder such as `relative/path` and add an environment variable named `EMPTY_VALUE` with a blank value. Both rows show inline errors; each **Add server** attempt keeps the dialog open, focuses the invalid field, and does not call `add_mcp_server`. Correct both to an absolute folder and a non-empty value, then submit and confirm the server is added. Also confirm a blank folder and an untouched variable row still submit, and repeat a validation check from the wizard's **Browse catalog** and a local preset's **Advanced** settings.
- **Open the list.** From MCP servers choose `await page.getByRole("button", {name: "Saved (3)"}).click()`. Check `notion`, `linear`, and `filesystem`; `linear` shows `Sign-in needed`.
- **Search and no-match.** Fill `Search servers` with `linear`: `await page.getByRole("searchbox", { name: "Search servers" }).fill("linear")`. Only `linear` remains and the status reads `Showing 1 of 3 servers`. Fill `missing` to see `No matches`; **Clear search** restores all rows. Search also matches type and status labels.
- **Add a web server.** Choose **Catalog → Custom server**, keep **Web server**, fill `Name` with `verify-remote` and `Server URL` with `https://mcp.example.com/mcp`, open **Advanced**, check **Sign in later**, then click the dialog's **Add server**. The pane opens with `Sign-in needed`, and calls contain `add_mcp_server`.
- **Sign in.** Click **Sign in** in the pane. The toast reads `Signed in to verify-remote.`, the status becomes `Ready`, and calls contain `authorize_mcp_server`. Testing mode completes this synchronously; it does not exercise the browser sign-in.
- **Add a local app with a hidden environment value.** In **Custom server**, click the `Local app` option card, fill `Name` with `verify-local`, replace `npx` in `Program` with `/usr/local/bin/mcp-tool`, enter `--port` and `8080` on separate lines in `Arguments`, and choose a `Folder`. Choose **Add variable**, fill `Environment variable name, row 1` with `MCP_TOKEN` and `Environment variable value, row 1` with a synthetic value. Assert that value input has `type="password"` and the synthetic value is absent from the page. Submit; the pane opens with status `Ready` and calls contain another `add_mcp_server`.
- **Add a Docker package.** In **Custom server**, click `Docker package`, fill `Name` with `verify-package` and `Package URL` with `https://example.com/mcp-manifest.json`, then submit. The toast reads `verify-package added.`, the pane opens, and calls contain `add_mcp_server`.
- **See where it is used.** Open `notion`; verify the catalog logo renders from `inspect_mcp_server`, wait for `[data-mcp-attached="web"]` under **Sandboxes**, assert it shows `web`, `Running`, and a **Stop using** button, and confirm **Add to sandbox** is absent while all running sandboxes already have it. Open `linear` and assert `Not used in any sandbox.` The fixture reads usage from each sandbox's summary. Use **Refresh sandboxes** to re-read.
- **Use and stop using.** Open `linear`, click **Sign in**, wait for `Signed in to linear.`, click **Add to sandbox**, choose the `web` option, and click **Add to sandbox**. The toast reads `Added linear to web.`, **Sandboxes** now lists `web`, and `web` is removed from the dropdown. Click **Stop using** on the `web` row and wait for `Removed linear from web.`; the section returns to `Not used in any sandbox.` and `web` reappears in **Add to sandbox**. Calls contain `load_mcp_server` and `unload_mcp_server`; the server row and saved setup do not change.
- **Long sandbox names.** On `notion`, override `mcp_server_sandboxes` with a 128-character running sandbox name, refresh, and set the viewport to `600x700`: `.panecontent` and `.mcp-attached` have no horizontal overflow, the name ellipsizes while keeping its full text and title, and the **Running** badge and **Stop using** button stay inside the pane and viewport.
- **Stopped and unreadable usage checks.** Force `mcp_server_sandboxes` to return `{"sandboxes":[],"stopped":2,"unchecked":0}` and open a server: the pane says `Not used in any running sandbox.` and `2 stopped sandboxes were not checked.`, and still offers **Add to sandbox** when a running sandbox lacks the server. Force `{"sandboxes":[],"stopped":0,"unchecked":2}`: the pane says `Not used in any sandbox that could be checked.` and `Couldn’t check 2 sandboxes.`, never `Not used in any sandbox.`, and offers no **Add to sandbox** control. A command failure shows **Couldn’t check sandboxes.** with **Try again** and no **Add to sandbox** control, including on the first check; a failed refresh keeps the previous list labelled `Showing the last check.` but still offers no **Add to sandbox** until **Try again** succeeds.
- **No running sandbox.** Stop `web` from its dashboard inspector, then open `MCP servers` → `Saved` → `notion`. The pane reads `Start a sandbox to use this server.`; there is no `Add to sandbox` select or button, and stopped rows have no **Stop using** button. A reload restarts `web`.
- **Remove a server.** Open `notion` and click **Remove server** in the pane header. The dialog `Remove notion?` says what is deleted; click its **Remove server**. The toast reads `notion removed.`, the list returns, the `notion` row is gone, and calls contain `remove_mcp_server`.
- **Refresh failure and retry.** With rows visible, force a temporary failure: `await page.evaluate(() => window.sandyTesting.setOverrides({ mcp_servers: { error: "MCP list unavailable" } }))`. Click **Refresh servers**; the alert `Couldn’t load servers.` contains the message and the previous rows stay visible. Restore with `setOverrides({})` and click **Try again**; the alert clears and the rows remain.
- **Empty list.** Remove all three seeded servers; `No servers yet` appears with **Add server** and the count reads `0`. Refresh and verify the empty state persists without an error. Add a first server, return to the list and verify the row and `add_mcp_server` call. A reload restores the seeded list.
- **Proof.** Use `capture("mcp-remote-signed-in")`, `capture("mcp-local-masked-env")`, `capture("mcp-refresh-error")`, `capture("mcp-no-running-sandbox")`, `capture("mcp-removed")`, or `capture("mcp-empty")`; set `report.action` and `report.expected`, and attach the pane or list ARIA snapshot. `report.calls` must contain the matching command (`add_mcp_server`, `authorize_mcp_server`, `load_mcp_server`, `unload_mcp_server`, `remove_mcp_server`).

## Gotchas

- The CLI reports both local programs and Docker packages as `local stdio`; only inspection distinguishes the saved definitions, so the list may show a package as a local app.
- The **Sandboxes** list verifies itself after a change; do not assert only the toast. A failed or unavailable per-sandbox check is not evidence that a server is unused, so **Add to sandbox** is withheld until a complete check succeeds and stays disabled while an existing list refreshes.
- Sign-in is simulated. The fixture flips the status to `Ready` without a browser round trip, and the pane stops offering **Sign in** after a successful run. Do not use this to prove the real browser handoff.
- A server that reports **Sign-in needed** disables **Add to sandbox**. Sign in first, or choose the seeded `notion` server for use/stop checks.
- Remote registration simulates successful consent (`Ready`) unless **Sign in later** is checked under **Advanced**. Use that option or the seeded `linear` server to verify the transition from `Sign-in needed` to `Ready`.
- Environment values are hidden. Assert the value input is a password field and that the synthetic value disappears after the dialog closes; never paste a real token.
- The radio inputs sit under their option cards, so clicking the input can be intercepted. Click the card label (`page.locator("label.option", { hasText: "Local app" })`) or the option text.
- The local app's accessible field names include their help copy where present. Target `Program` and `Folder` by name.
- Removing a server deletes its saved setup and any CLI token; it does not stop using the server in sandboxes that already have it. The confirmation says so.
- A refresh failure is not a first-load error: the previous rows stay visible with the alert above them. **Try again** uses the live page; a pending reply can only be cleared by reload.
- The toast stays until dismissed or replaced. Calls include plugin names; assert command membership, never an exact array.
