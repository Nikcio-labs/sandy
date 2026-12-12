# MCP servers

MCP servers is the computer-wide registry of Model Context Protocol servers. The page lists every server the CLI reports, registers hosted endpoints, manifests, and local commands, authorizes remote servers, loads a server into one running sandbox, removes saved configurations, and surfaces search, empty, and refresh-failure states. A server stays on the computer until it is loaded; loading and unloading change only the selected running sandbox.

## Sub-features

- `mcp-browse` — rows show name, server type, transport, and status; the header counts the configured servers.
- `mcp-search` — search matches name, transport, and status, with a result count and a no-match state that offers **Clear search**.
- `mcp-refresh` — **Refresh MCP servers** re-reads the server list and running sandboxes; a failed read keeps the previous rows and offers **Try again**.
- `mcp-detail` — a row opens a pane with type, status, location, the sandboxes that have it attached, trust and cleanup consequences, and **Remove server**.
- `mcp-attachments` — **Attached to** lists local sandboxes from their gateway summaries, including stopped ones; unreadable sandboxes are counted as unchecked, and the list refreshes after load or unload.
- `mcp-add-remote` — register a hosted HTTP endpoint, with optional **Skip OAuth** and an optional OAuth client ID.
- `mcp-add-manifest` — register a manifest URL that the CLI fetches to configure the server.
- `mcp-add-command` — register a local executable with one argument per line, an optional working directory, and write-only environment values.
- `mcp-import-config` — **Import JSON configuration** fills a local server from a `servers` or `mcpServers` block, including args, cwd, and environment values; **Use Azure DevOps example** fills the documented `npx` setup.
- `mcp-add-validation` — name, URL, executable, and environment-variable problems stay in the dialog and block the add.
- `mcp-authorize` — **Authorize** runs the remote OAuth flow and changes the reported status to **Ready**.
- `mcp-load` — load a server into a chosen running sandbox, or unload it; neither action changes the saved host configuration. With no running sandbox the pane explains where to start one.
- `mcp-remove` — confirmation names the saved configuration and token cleanup; removing closes the pane and drops the row.
- `mcp-empty` — a library with no servers explains how to add one; a search with no matches has its own state.

## How to get to it (user POV)

- Choose **MCP servers** (the MCP logo) in the rail.
- **Add MCP server** in the page header, or the same button in the empty state, opens the registration dialog.
- Select a row to open its detail pane; **Back to `<name>`** returns to the list.
- In the list, use **Search MCP servers** or **Refresh MCP servers**.
- In a server's pane, use **Authorize**, choose a **Sandbox** and use **Load into sandbox** or **Unload from sandbox**, or choose **Remove server**.

## Driving it with Playwright

Preconditions:

- Run inside `withSandy("ready", async ({ page, capture, report }) => { ... })`; the doctor gates.
- The fixture seeds `notion` (remote, ready), `linear` (remote, authorization required), and `filesystem` (stdio, ready); `web` is running and `experiments` stopped.
- Every reload restores the three seeded servers and discards added or removed servers. Registration and lifecycle changes are in-memory.
- Use the region named after the server for its pane: `page.getByRole("region", { name: "notion" })`.

- **Open the list.** Choose the rail entry: `await page.getByRole("button", { name: "MCP servers" }).click()`. Assert the heading `MCP servers`, the count `3`, and rows `notion`, `linear`, and `filesystem`; `linear` shows `Authorization required`.
- **Search and no-match.** Fill `Search MCP servers` with `linear`: `await page.getByRole("searchbox", { name: "Search MCP servers" }).fill("linear")`. Only `linear` remains and the status reads `Showing 1 of 3 MCP servers`. Fill `missing` to see `No matching MCP servers`; **Clear search** restores all rows. Search uses the CLI transport and status strings, not the displayed type label.
- **Add a remote server.** Open **Add MCP server**, keep **Remote HTTP URL**, fill `Server name` with `verify-remote` and `Server URL` with `https://mcp.example.com/mcp`, select **Skip OAuth**, then click the dialog's **Add server**. The pane opens with `Authorization required`, and calls contain `add_mcp_server`.
- **Authorize it.** Click **Authorize** in the pane. The toast reads `Authorization finished for verify-remote.`, the status becomes `Ready`, and calls contain `authorize_mcp_server`. Testing mode completes this synchronously; it does not exercise the browser OAuth flow.
- **Add a local command with a masked environment value.** In **Add MCP server**, click the `Local executable` option card (the radio itself is covered by the card), fill `Server name` with `verify-local`, `Executable` with `/usr/local/bin/mcp-tool`, `Arguments (one per line)` with `--port` and `8080`, and a working directory. Choose **Add variable**, fill `Environment variable name, row 1` with `MCP_TOKEN` and `Environment variable value, row 1` with a synthetic value. Assert that value input has `type="password"` and the synthetic value is absent from the page. Submit; the pane opens with status `Ready` and calls contain another `add_mcp_server`.
- **Import an Azure DevOps configuration.** In **Add MCP server** → `Local executable`, click **Import JSON configuration** and fill `MCP configuration JSON` with a `servers.ado` block using `type: "stdio"`, `command: "npx"`, the `@azure-devops/mcp` arguments, and `ado_mcp_project`/`ado_mcp_team` environment values. Click **Use configuration**: the name, executable, arguments, and two environment rows fill in, with both values masked. Assert the submitted `add_mcp_server` request carries the exact args and environment pairs. **Use Azure DevOps example** performs the same fill without JSON and replaces any current local fields.
- **Add a manifest.** In **Add MCP server**, click `Local manifest URL`, fill `Server name` with `verify-manifest` and `Manifest URL` with `https://example.com/mcp-manifest.json`, then submit. The toast names the server, the pane opens, and calls contain `add_mcp_server`. Expect `Local command` with transport `Local STDIO` and status `Ready`.
- **See attached sandboxes.** Open `notion`; under **Attached to**, wait for `[data-mcp-attached="web"]` and assert it shows `web` and `Running`. Open `linear` and assert `Not attached to any sandbox.` The fixture reads attachments from each sandbox's gateway summary. Use **Refresh attached sandboxes** to re-read.
- **Load and unload.** Open `linear`, wait for the `Sandbox` select to read `web`, and click **Load into sandbox**. The toast reads `Loaded linear into web.` and **Attached to** now lists `web`. Click **Unload from sandbox** and wait for `Unloaded linear from web.`; the section returns to `Not attached to any sandbox.`. Calls contain `load_mcp_server` and `unload_mcp_server`; the server row and saved configuration do not change.
- **Unreadable attachment checks.** Force `mcp_server_sandboxes` to return `{"sandboxes":[],"unchecked":2}` and open a server: the pane says `No attachments found in the sandboxes that could be checked.` and `2 sandboxes could not be checked.`, never `Not attached to any sandbox.` A command failure shows **Couldn’t check attached sandboxes.** with **Try again**.
- **No running sandbox.** Stop `web` from its dashboard inspector, then open `MCP servers` → `notion`. The pane reads `No sandboxes are running. Start one from the Sandboxes page, then come back to load this server.`; there is no `Sandbox` select or load/unload button. A reload restarts `web`.
- **Remove a server.** Open `notion` and click **Remove server**. The dialog `Remove notion?` explains what is deleted; click its **Remove server**. The toast reads `notion removed from this computer.`, the list returns, the `notion` row is gone, and calls contain `remove_mcp_server`.
- **Refresh failure and retry.** With rows visible, force a temporary failure: `await page.evaluate(() => window.sandyTesting.setOverrides({ mcp_servers: { error: "MCP list unavailable" } }))`. Click **Refresh MCP servers**; the alert `Couldn’t load MCP servers.` contains the message and the previous rows stay visible. Restore with `setOverrides({})` and click **Try again**; the alert clears and the rows remain.
- **Empty library.** Remove all three seeded servers; `No MCP servers yet` appears with **Add MCP server** and the count reads `0`. Refresh and verify the empty state persists without an error. Add a first server, return to the list and verify the row and `add_mcp_server` call. A reload restores the seeded list.
- **Proof.** Use `capture("mcp-remote-authorized")`, `capture("mcp-local-masked-env")`, `capture("mcp-refresh-error")`, `capture("mcp-no-running-sandbox")`, `capture("mcp-removed")`, or `capture("mcp-empty")`; set `report.action` and `report.expected`, and attach the pane or list ARIA snapshot. `report.calls` must contain the matching command (`add_mcp_server`, `authorize_mcp_server`, `load_mcp_server`, `unload_mcp_server`, `remove_mcp_server`).

## Gotchas

- The CLI reports both local commands and manifests as `local stdio`; only inspection distinguishes the saved definitions.
- The **Attached to** list verifies itself after a load or unload; do not assert only the toast. A failed or unavailable per-sandbox check is not evidence that the registration is detached.
- Authorization is simulated. The fixture flips the status to `Ready` without a browser round trip, and the remote pane still offers **Authorize** after a successful run. Do not use this to prove the real OAuth handoff.
- Remote registration simulates successful consent (`Ready`) unless **Skip OAuth** is selected. Use that option or the seeded `linear` server to verify the transition from `Authorization required` to `Ready`.
- Environment values are write-only. Assert the value input is a password field and that the synthetic value disappears after the dialog closes; never paste a real token.
- The radio inputs sit under their option cards, so clicking the input can be intercepted. Click the card label (`locator("label.option", { hasText: "Local executable" })`) or the option text.
- The local command's accessible field names include their help copy. Target the executable and working directory with name prefixes (`/^Executable/`, `/^Working directory/`) rather than bare substring matching.
- Removing a server deletes its saved configuration and any CLI token; it does not unload the server from sandboxes that already have it. The confirmation copy says so.
- A refresh failure is not a first-load error: the previous rows stay visible with the alert above them. **Try again** uses the live page; a pending reply can only be cleared by reload.
- Search matches the raw name, transport, and status, not the displayed `Remote HTTP` or `Local command` type label.
- The toast stays until dismissed or replaced. Calls include plugin names; assert command membership, never an exact array.
