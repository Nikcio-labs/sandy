# MCP servers

Manage host registrations for the [Docker Sandboxes MCP gateway](https://docs.docker.com/ai/sandboxes/mcp-gateway/). Sign in to `sbx` first. This page manages local Docker Sandboxes registrations, not cloud sandboxes or Docker Desktop's MCP Toolkit.

```mermaid
%% title: MCP registration and access flow
flowchart LR
  pick["Catalog or Custom"] --> save["sbx mcp add"]
  save --> store["OS Credential Store"]
  save --> saved["Saved List"]
  saved --> attach["Sandbox Inspector"]
  saved --> tpl["Templates (by name)"]
```

## Catalog and custom servers

- **Catalog** bundles preset endpoints and commands (GitHub, Azure DevOps, Playwright, MongoDB, Linear, Sentry, Supabase, Neon, PostHog, Datadog, Atlassian, Hugging Face, Microsoft Learn, Brave Search, Firecrawl, Perplexity, Docker Releases, and more). Browsing does not contact providers; searching matches name, type, and task (for example **Jira** finds Atlassian).
- **[Create](create.md) → MCP servers → Browse catalog** shares the same setup form. **Add & select** saves to the host immediately and selects the name for the template.
- **Custom server** validates live: unique name (`<= 125` chars, letter/digit start, letters/digits/dots/underscores/hyphens, `none` reserved), HTTP(S) URL without embedded credentials, absolute optional working folder, and non-empty values for named variables. Registration changes are locked across Sandy windows. Setup and removal dialogs share standard width (capped at `680px` for wide forms) and close on backdrop click, `Escape`, or **Close**/**Cancel** unless busy.

| Type | Runs where | Auth / secrets |
| --- | --- | --- |
| **Web server** (`remote http`) | Hosted HTTP(S) endpoint | Browser OAuth or custom headers (`mcp:<name>:header-*` / `client_secret` via stdin in Docker's secret store). |
| **Docker package** (`local stdio`) | Resolved OCI manifest in host Docker | Docker must be running on the host. |
| **Local app** (`local stdio`) | Host executable (for example `npx`, `docker`) | Runs **outside sandbox isolation** with host permissions; variables stored in the OS credential store. |

- Provider presets keep guided controls in sync with **URL**, **Arguments**, and **Variables** under **Advanced**. Secret fields start masked with a show/hide toggle and never allow duplicate variable or header names.
- Explicit `Authorization` headers replace OAuth; Docker keeps header/client secrets after server removal (manage `mcp:*` rows in **Settings → Secrets** or `sbx secret rm`).

## Manage access

- **Saved** accepts both the `sbx mcp ls --json` array (v0.48+) and legacy `{ servers }` object; invalid output or command failure shows an error rather than an empty list.
- Each server's detail pane runs `sbx inspect` across local sandboxes (stopped unchecked sandboxes are reported separately from unreadable running ones). Failed refreshes retain the last check with **Try again**.
- **Add to sandbox** lists only unattached running sandboxes and is withheld while checking, failed, stale, or incomplete. **Stop using** detaches from that sandbox only; both actions work in static and dynamic gateway modes and persist across restarts.
- Stop using a server in each sandbox **before** confirming removal if you want to cut off access. Removing a registration does not terminate running processes.

## Local OS credentials

- Local servers without variables register directly. With variables, Sandy stores executable, args, working dir, and env values together in one OS credential (macOS Keychain, Windows Credential Manager, or Linux Secret Service) with no plaintext fallback, writing only a random ID on disk.
- Sandy registers a fixed wrapper (direct executable on Windows) that reads the credential, sets env vars, and preserves stdio pipes without exposing secrets to argv, registration files, or logs.
- Failed adds roll back credentials; removing through Sandy deletes them (external `sbx mcp rm` leaves stale `com.nikcio.sandy.launcher` entries to clear manually).

## Verification

- Run `pnpm test:properties both fuzzServers` and `servers` (search filtering, restoring rows, and **Add server** dialog opening focused on **Name**).
- Cover all three server types, duplicate/invalid inputs, masked headers and variables, Azure domain sync, deferred sign-in, usage list checking/stale states, withholding **Add to sandbox** on incomplete checks, and confirmed removal.
- From `src-tauri`, run `cargo test --workspace --locked` (plus `--ignored` keyring tests `mcp::` and `mcp_launcher` with a disposable unlocked keyring). Smoke-test real host registration, OAuth, and restarts per OS.
