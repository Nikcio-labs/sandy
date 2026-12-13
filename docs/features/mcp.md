# MCP servers

Open **MCP servers** in the rail to manage the [Docker Sandboxes MCP gateway](https://docs.docker.com/ai/sandboxes/mcp-gateway/). Sign in to `sbx` first. Supported agents connect to one gateway inside each sandbox; the CLI manages the servers saved on the host. This page targets local Docker Sandboxes, not cloud sandboxes or Docker Desktop's MCP Toolkit.

## Catalog

**MCP servers** opens the catalog. Search by name, type or task (for example **Jira** finds Atlassian). Choose a card to review the provider's endpoint or local command. Names are editable and a number is suggested if the default is taken. Choosing a card does not run it. **Saved** lists registrations reported by `sbx`, including ones added outside Sandy. The catalog is bundled with Sandy; browsing does not contact providers or infer a registration's identity from its name.

**Review template → Browse catalog** offers the same choices. **Add & select** registers the server and selects it for this template. Return to **Catalog** to pick another setup or cancel to keep your draft. Select existing registrations directly in Review. Saving a registration does not attach it to any running sandbox.

Most presets use the provider's hosted endpoint. [Azure DevOps](https://github.com/microsoft/azure-devops-mcp/blob/main/docs/GETTINGSTARTED.md) uses Microsoft's local server: supply the organization part of `dev.azure.com/contoso` and sign in on first use. [GitHub](https://github.com/github/github-mcp-server) runs in Docker with a personal access token. Playwright, Brave Search, Firecrawl, Perplexity and MongoDB use `npx`; MongoDB starts read-only. Docker Releases uses an OCI package from Docker's samples. Local tools require the indicated runtime on the host. Registration alone does not prove a tool can start or an account has access.

Endpoint references: [MCP Registry](https://registry.modelcontextprotocol.io/), [Docker](https://docs.docker.com/ai/sandboxes/mcp-gateway/), [Sentry](https://mcp.sentry.dev/), [Vercel](https://vercel.com/docs/mcp/vercel-mcp), [Datadog](https://docs.datadoghq.com/mcp_server/) and [ClickUp](https://developer.clickup.com/docs/connect-an-ai-assistant-to-clickups-mcp-server). Logos are bundled from [Simple Icons](https://github.com/simple-icons/simple-icons) (CC0, v16.41.0 and v11.15.0 for Azure DevOps, Microsoft, Canva and Playwright), [Context7](https://github.com/upstash/context7/blob/master/public/icon.png) and [Firecrawl](https://www.firecrawl.dev/favicon.png). Brands belong to their respective owners.

## Custom server and sign-in

Choose **Custom server** and give it a unique name of up to 125 characters. Start with a letter or digit and use letters, digits, dots, underscores or hyphens. `none` is reserved. Sandy checks for duplicates and locks registration changes across Sandy windows because `sbx mcp add` can replace a registration. Avoid changing the same registration from the CLI at the same time. Remove and re-add to change a definition or rotate local values.

- **Web server** (default): enter an HTTP(S) endpoint without embedded credentials. The CLI handles browser consent and stores tokens on the host. **Advanced** offers **Sign in later** and a pre-registered OAuth client ID. To finish authorization, open **Saved**, select the server and choose **Sign in**. Custom headers, confidential client secrets and scopes require the CLI.
- **Docker package**: use a trusted registry entry, `server.json` or `server.yaml` describing an OCI stdio package. `sbx` resolves the image and runs it with Docker on the host. Docker must be running.
- **Local app**: enter a trusted program (defaults to `npx`), one argument per line, and an optional folder. Use **Add variable** for environment values, including secrets. Keep secrets out of URLs and arguments. For `docker run`, pass `-e` and the variable name as separate arguments to forward the value into the container.

Local programs run with your host permissions **outside sandbox isolation**. Their tools can access host files, networks and credentials. Only add servers you trust. Dynamic gateways can discover and use saved servers without an explicit action from Sandy.

### Setting up a local server

The program and arguments must already work on this computer; Sandy does not install packages. For Node-based servers, `npx` resolves from `PATH`; on Windows, package-manager shims such as `npx.cmd` are launched correctly. Environment values are stored in the OS credential store as described below, so they never enter the CLI registration. Copy the command, arguments, folder and variable names from the server's documentation; Sandy does not import client configuration files.

After adding a server, select it in the list. A remote server that still needs consent shows **Sign-in needed** and a **Sign in** button in the pane. Choose a running sandbox and **Use in sandbox** to give that sandbox the server's tools.

## Manage access

Search or refresh to see the CLI's registration list, plain server type and status. Sandy accepts the [array returned by `sbx mcp ls --json` since v0.48.0](https://docs.docker.com/ai/sandboxes/workflows/automation/#update-scripts-for-v0480) and the older report with a `servers` field. An empty array (`[]`) means no registrations: the page shows **No servers yet** and you can add the first server. Invalid output or a failed command shows an error instead. The page reloads after changes; refresh manually after external changes or a timeout, since the CLI operation may still finish.

The CLI lists both local executables and resolved OCI manifests as `local stdio`. Remote HTTP endpoints use `remote http`; `needs-auth` appears as **Sign-in needed**. The registration list does not indicate which sandboxes are using each server.

The dashboard's sandbox inspector and template setup use the same host registrations from this page. The inspector reads `sbx inspect` to list the servers added to the selected sandbox, including while it is stopped, and can add or remove them in a running sandbox. Template setup records selected names only; a new sandbox adds them after creation, while a resumed sandbox keeps its current servers.

Selecting a registration shows **Sandboxes**, the local sandboxes that have the server, including stopped ones. Sandy checks each sandbox's `sbx inspect` summary; the host registration list does not report this. A sandbox whose state cannot be read is counted as unchecked rather than shown as not using the server. The list refreshes when the pane opens, after a successful change, and on request.

Select a registration and a running sandbox to use the server there, or **Stop using** it. The running list comes independently from `sbx ls`. Both actions work in dynamic and static modes and persist across restarts. Stopping does not revoke the registration or prevent dynamic rediscovery. Sandy does not select a startup mode or infer usage from the host list.

Stop using the server in each sandbox **before** confirming removal if you want to end access. Removing a registration does not stop existing processes. The CLI removes the OAuth access token but can retain separately stored client or header secrets.

## Local credentials

Without variables, Sandy registers the command directly. Otherwise it stores the executable, arguments, working directory and all variable values together in one OS credential (macOS Keychain, Windows Credential Manager or Linux Secret Service). There is no plaintext fallback. The app data record contains only a random ID. The registration invokes a fixed shell wrapper with Sandy's executable path and that ID; Windows invokes Sandy directly. The headless launcher retrieves the credential, sets the process environment and preserves the gateway's stdio pipes without opening a window. The shell never evaluates user input. Environment values are masked, never displayed again, and do not enter the registration, launcher arguments or diagnostic log.

The credential store must be accessible to the desktop user and gateway at launch. Moving Sandy can invalidate the saved executable path. On macOS, move a translocated app to Applications and reopen it first. On Linux, Sandy uses the persistent AppImage path. A launch failure returns a nonzero exit and a fixed diagnostic on stderr, leaving stdout available for MCP.

Failed registration rolls back the credential; removal through Sandy deletes it. External `sbx mcp rm` leaves the credential behind. Adding the same name again clears stale credentials first. If cleanup fails, unlock the credential store and retry. If a launcher record is damaged, Sandy moves it aside rather than guessing which credential to delete. Check the `com.nikcio.sandy.launcher` entries in the OS credential manager and remove only the stale ID, then retry.

## Verification

- Run `pnpm test` and the [browser journeys](../../.agents/skills/verify-sandy/features/mcp.md) for all three registration types, masked variables, sign-in, use/stop, usage lists, refresh errors and confirmed removal.
- Also drive the [sandbox inspector](../../.agents/skills/verify-sandy/features/dashboard.md), [Create wizard](../../.agents/skills/verify-sandy/features/create.md), and [Templates](../../.agents/skills/verify-sandy/features/templates.md) journeys. They cover reads for running and stopped sandboxes, adding a server from the inspector, saving a template with selected names, adding them on a new launch, and keeping a resumed sandbox's current servers.
- From `src-tauri`, run `cargo test --workspace --locked`. With a disposable unlocked keyring, run `cargo test -p sandy --lib mcp:: -- --ignored` for rollback and, on Unix, `cargo test -p sandy --test mcp_launcher -- --ignored` for literal arguments, stdio and failure after deletion.
- On a signed-in host, create a sandbox, add and remove a server from its inspector, then save a template with a selected server and launch both a new name and an existing name. Confirm the new sandbox has the template's tools and the resumed sandbox keeps its prior set. Complete sign-in, run a Docker package with Docker running, then run a local server that verifies a synthetic variable without printing it. Check the agent's tool list after adding, restarting and stopping. Check the credential store after removal and retry with a locked store. Repeat on each supported desktop OS.
