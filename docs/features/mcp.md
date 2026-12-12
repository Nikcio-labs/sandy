# MCP servers

Open **MCP servers** in the rail to manage the [Docker Sandboxes MCP gateway](https://docs.docker.com/ai/sandboxes/mcp-gateway/). Sign in to `sbx` first. Supported agents connect to one gateway inside each sandbox; the CLI manages the registrations on the host. This page targets local Docker Sandboxes, not cloud sandboxes or Docker Desktop's MCP Toolkit.

## Register and authorize

Choose **Add MCP server** and give it a unique name of up to 125 characters. Start with a letter or digit and use letters, digits, dots, underscores or hyphens. `none` is reserved. Sandy checks for duplicates and locks registration changes across Sandy windows because `sbx mcp add` can replace a registration. Avoid changing the same registration from the CLI at the same time. Remove and re-add to change a definition or rotate local values.

- **Remote HTTP URL**: enter an HTTP(S) endpoint without embedded credentials. If required, supply a pre-registered OAuth client ID. The CLI handles browser consent and stores tokens on the host. **Skip OAuth** defers consent; use **Authorize** later or to renew access. Custom headers, confidential clients, scopes and other advanced settings require the CLI.
- **Local manifest URL**: use a trusted registry entry, `server.json` or `server.yaml` describing an OCI stdio package. `sbx` resolves the image and runs it with Docker on the host. Docker must be running.
- **Local executable**: enter a trusted program, one argument per line, and an optional working directory. Use **Add variable** for environment values, including secrets. Keep secrets out of URLs and arguments. For `docker run`, pass `-e` and the variable name as separate arguments to forward the value into the container.

Local programs run with your host permissions **outside sandbox isolation**. Their tools can access host files, networks and credentials. Only register servers you trust. Dynamic gateways can discover and load registrations without an explicit load from Sandy.

### Setting up a local server

Choose **Local executable**, or paste an existing client configuration with **Import JSON configuration**. Sandy accepts the common `servers` and `mcpServers` shapes, copies the command, arguments, working directory, and environment variables into the form, and skips remote entries. A configuration with several local servers offers a chooser. Nothing is registered until **Add server**, so review placeholders and values first.

The executable and arguments must already work on this computer; Sandy does not install packages. For Node-based servers, `npx` resolves from `PATH`; on Windows, package-manager shims such as `npx.cmd` are launched correctly. Environment values are stored in the OS credential store as described below, so they never enter the CLI registration.

Azure DevOps MCP is a typical local setup. Install Node.js and the Azure CLI on the host, sign in with `az login`, then use **Use Azure DevOps example** or import this configuration:

```json
{
  "servers": {
    "ado": {
      "type": "stdio",
      "command": "npx",
      "args": [
        "-y",
        "@azure-devops/mcp",
        "your-organization",
        "--authentication",
        "azcli"
      ],
      "env": {
        "ado_mcp_project": "your-project",
        "ado_mcp_team": "your-team"
      }
    }
  }
}
```

Replace the organization, project, and team placeholders. `azcli` uses the signed-in Azure CLI identity on the host; the server and its tools run outside the sandbox. If the example keeps project and team only in environment variables, that is also valid. After registering, load `ado` into a sandbox from the server's pane or the sandbox inspector.

## Manage access

Search or refresh to see the CLI's registration list, transport and status. Sandy accepts the [array returned by `sbx mcp ls --json` since v0.48.0](https://docs.docker.com/ai/sandboxes/workflows/automation/#update-scripts-for-v0480) and the older report with a `servers` field. An empty array (`[]`) means no registrations: the page shows **No MCP servers yet** and you can add the first server. Invalid output or a failed command shows an error instead. The page reloads after changes; refresh manually after external changes or a timeout, since the CLI operation may still finish.

The CLI lists both local executables and resolved OCI manifests as `local stdio`. Remote HTTP endpoints use `remote http`; `needs-auth` appears as **Authorization required**. The registration list does not indicate which sandboxes have loaded each server.

The dashboard's sandbox inspector and template setup use the same host registrations from this page. The inspector reads `sbx inspect` to show the sandbox's gateway mode and attached server names, including while stopped, and can attach or unload servers in a running sandbox. Template setup records selected names only; a new sandbox loads them after creation, while a resumed sandbox keeps its current attachments.

Selecting a registration also shows **Attached to**, the local sandboxes whose gateway currently has it loaded. Sandy checks each sandbox's `sbx inspect` summary; the host registration list does not report attachments. Running and stopped sandboxes both appear. A sandbox whose state cannot be read is counted as unchecked rather than shown as detached. The list refreshes when the pane opens, after a successful load or unload, and on request.

Select a registration and a running sandbox to load or unload tools for connected agents. The running list comes independently from `sbx ls`. Both actions work in dynamic and static modes and persist across restarts. Unloading does not revoke the registration or prevent dynamic rediscovery. Sandy does not select a startup mode or infer attachments from the host list.

Unload from each sandbox **before** confirming removal if you want to stop access. Removing a registration does not stop existing processes. The CLI removes the OAuth access token but can retain separately stored client or header secrets.

## Local credentials

Without variables, Sandy registers the command directly. Otherwise it stores the executable, arguments, working directory and all variable values together in one OS credential (macOS Keychain, Windows Credential Manager or Linux Secret Service). There is no plaintext fallback. The app data record contains only a random ID. The registration invokes a fixed shell wrapper with Sandy's executable path and that ID; Windows invokes Sandy directly. The headless launcher retrieves the credential, sets the process environment and preserves the gateway's stdio pipes without opening a window. The shell never evaluates user input. Environment values are masked, never displayed again, and do not enter the registration, launcher arguments or diagnostic log.

The credential store must be accessible to the desktop user and gateway at launch. Moving Sandy can invalidate the saved executable path. On macOS, move a translocated app to Applications and reopen it first. On Linux, Sandy uses the persistent AppImage path. A launch failure returns a nonzero exit and a fixed diagnostic on stderr, leaving stdout available for MCP.

Failed registration rolls back the credential; removal through Sandy deletes it. External `sbx mcp rm` leaves the credential behind. Adding the same name again clears stale credentials first. If cleanup fails, unlock the credential store and retry. If a launcher record is damaged, Sandy moves it aside rather than guessing which credential to delete. Check the `com.nikcio.sandy.launcher` entries in the OS credential manager and remove only the stale ID, then retry.

## Verification

- Run `pnpm test` and the [browser journeys](../../.agents/skills/verify-sandy/features/mcp.md) for all three registration types, masked variables, JSON import, the Azure DevOps example, authorization, load/unload, attachment lists, refresh errors and confirmed removal.
- Also drive the [sandbox inspector](../../.agents/skills/verify-sandy/features/dashboard.md), [Create wizard](../../.agents/skills/verify-sandy/features/create.md), and [Templates](../../.agents/skills/verify-sandy/features/templates.md) journeys. They cover attachment reads for running and stopped sandboxes, attaching a server from the inspector, saving a template with selected names, attaching them on a new launch, and keeping a resumed sandbox's existing attachments.
- From `src-tauri`, run `cargo test --workspace --locked`. With a disposable unlocked keyring, run `cargo test -p sandy --lib mcp:: -- --ignored` for rollback and, on Unix, `cargo test -p sandy --test mcp_launcher -- --ignored` for literal arguments, stdio and failure after deletion.
- On a signed-in host, create a sandbox, attach and unload a server from its inspector, then save a template with a selected server and launch both a new name and an existing name. Confirm the new sandbox has the template's tools and the resumed sandbox keeps its prior set. Complete OAuth, load a manifest with Docker running, then load a local server that verifies a synthetic variable without printing it. Check the agent's tool list after load, restart and unload. Check the credential store after removal and retry with a locked store. Repeat on each supported desktop OS.
