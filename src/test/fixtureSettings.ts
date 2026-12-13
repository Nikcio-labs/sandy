/**
 * Real `sbx settings ls --json` records captured from `sbx` v0.56.0 and mapped
 * to Sandy's `SettingRecordDto` shape (matching `src-tauri/src/sbx/settings.rs`).
 */

import type { SettingRecordDto } from "../domain/ipc/settings";

export const realSettingsResponse: SettingRecordDto[] = [
  {
    "key": "browser.enabled",
    "type": "bool",
    "description": "Allow sandboxed processes to open URLs in the host browser. Disabling it also prevents in-sandbox OAuth logins that redirect to localhost.",
    "default": true,
    "source": "default",
    "value": true
  },
  {
    "key": "claude.chrome",
    "type": "bool",
    "description": "Allow Claude Code to access host browser tabs through Claude in Chrome.",
    "default": false,
    "source": "default",
    "value": false
  },
  {
    "key": "claude.remoteControl",
    "type": "bool",
    "description": "Allow Claude Code's Remote Control to authenticate with the environment and session credentials the proxy holds on the host.",
    "default": false,
    "source": "default",
    "value": false
  },
  {
    "key": "clipboard.imagePaste",
    "type": "bool",
    "description": "Allow pasting host clipboard images into sandboxed agents and display applications (Ctrl+V).",
    "default": false,
    "source": "override",
    "value": true
  },
  {
    "key": "clipboard.textCopy",
    "type": "bool",
    "description": "Allow sandboxed processes and display applications to copy text to the host clipboard. Applies to running sandboxes.",
    "default": false,
    "source": "default",
    "value": false
  },
  {
    "key": "clipboard.textPaste",
    "type": "bool",
    "description": "Allow pasting host clipboard text into display applications with a native paste gesture. Applies to running sandboxes.",
    "default": false,
    "source": "default",
    "value": false
  },
  {
    "key": "clone.originFromSource",
    "type": "bool",
    "description": "Point origin in a --clone sandbox at the read-only host mount instead of the host's origin URL. Applies when a sandbox starts.",
    "default": false,
    "source": "default",
    "value": false
  },
  {
    "key": "daemon.log.maxAgeDays",
    "type": "int",
    "description": "Days to keep rotated daemon logs (maximum 3650). 0 keeps them regardless of age, subject to the backup limit.",
    "default": 0,
    "source": "default",
    "value": 0,
    "requiresRestart": true
  },
  {
    "key": "daemon.log.maxBackups",
    "type": "int",
    "description": "Number of rotated daemon logs to keep. 0 keeps all, subject to the age limit.",
    "default": 3,
    "source": "default",
    "value": 3,
    "requiresRestart": true
  },
  {
    "key": "daemon.log.maxSizeMB",
    "type": "int",
    "description": "Size in MB at which daemon.log rotates (minimum 1).",
    "default": 50,
    "source": "default",
    "value": 50,
    "requiresRestart": true
  },
  {
    "key": "diagnostics.autoUpload",
    "type": "string",
    "description": "Tri-state consent for automatic diagnostics bundle upload on error: \"\" (never asked; prompts and uploads nothing), \"yes\" (accepted; upload), \"no\" (declined; never prompt again).",
    "default": "",
    "source": "default",
    "value": ""
  },
  {
    "key": "egress.maxPendingConnections",
    "type": "int",
    "description": "Maximum outbound connections all sandboxes together can have still connecting at once. Further connections wait for one to finish. 0 removes the limit.",
    "default": 1024,
    "source": "default",
    "value": 1024,
    "requiresRestart": true
  },
  {
    "key": "egress.maxPendingConnectionsPerSandbox",
    "type": "int",
    "description": "Maximum outbound connections one sandbox can have still connecting at once. Further connections wait for one to finish. 0 removes the limit.",
    "default": 256,
    "source": "default",
    "value": 256,
    "requiresRestart": true
  },
  {
    "key": "egress.stalledConnectionTimeoutSeconds",
    "type": "int",
    "description": "Seconds, up to 3600, an outbound connection can go without the remote end acknowledging data before it is closed, so a connection stranded by a network change such as a VPN connecting fails instead of hanging. 0 turns this off. Changes apply to new sandboxes, and to existing ones after the daemon restarts.",
    "default": 30,
    "source": "default",
    "value": 30,
    "requiresRestart": true
  },
  {
    "key": "env.rememberHostCommands",
    "type": "bool",
    "description": "Let an approval of an environment's host commands cover later runs of the same commands, instead of asking each time.",
    "default": false,
    "source": "default",
    "value": false
  },
  {
    "key": "kit.allowLocalKits",
    "type": "bool",
    "description": "Allow installing kits from local directories or ZIP files. Set to false to require a remote source.",
    "default": true,
    "source": "default",
    "value": true
  },
  {
    "key": "kit.allowedSources",
    "type": "json",
    "description": "JSON array of allowed kit source prefixes (e.g. [\"docker.io/\", \"ghcr.io/docker/\"]). Use [\"*\"] to allow any remote source.",
    "default": [
      "docker.io/",
      "dhi.io/"
    ],
    "source": "override",
    "value": [
      "docker.io/",
      "dhi.io/",
      "github.com/nikcio/docker-sandboxing",
      "github.com/nikcio/docker-sandboxing.git"
    ]
  },
  {
    "key": "kit.ignoreTransparencyLog",
    "type": "bool",
    "description": "Verify keyless kit signatures without requiring a Rekor transparency-log entry (for private kits signed with --tlog-upload=false).",
    "default": false,
    "source": "default",
    "value": false
  },
  {
    "key": "kit.requireSignature",
    "type": "bool",
    "description": "Require a valid signature from a trusted signer (kit.trustedSigners) before installing a kit.",
    "default": false,
    "source": "default",
    "value": false
  },
  {
    "key": "kit.shortcuts.claude",
    "type": "string",
    "description": "Kit reference (registry reference, oci:// or git+ URL, or absolute path) that `sbx run claude` and `sbx create claude` resolve instead of the default kit for claude. Applies to local sandboxes only. Unset to restore the default.",
    "default": "",
    "source": "default",
    "value": ""
  },
  {
    "key": "kit.shortcuts.claude-bedrock",
    "type": "string",
    "description": "Kit reference (registry reference, oci:// or git+ URL, or absolute path) that `sbx run claude-bedrock` and `sbx create claude-bedrock` resolve instead of the default kit for claude-bedrock. Applies to local sandboxes only. Unset to restore the default.",
    "default": "",
    "source": "default",
    "value": ""
  },
  {
    "key": "kit.shortcuts.claude-vertex",
    "type": "string",
    "description": "Kit reference (registry reference, oci:// or git+ URL, or absolute path) that `sbx run claude-vertex` and `sbx create claude-vertex` resolve instead of the default kit for claude-vertex. Applies to local sandboxes only. Unset to restore the default.",
    "default": "",
    "source": "default",
    "value": ""
  },
  {
    "key": "kit.shortcuts.codex",
    "type": "string",
    "description": "Kit reference (registry reference, oci:// or git+ URL, or absolute path) that `sbx run codex` and `sbx create codex` resolve instead of the default kit for codex. Applies to local sandboxes only. Unset to restore the default.",
    "default": "",
    "source": "default",
    "value": ""
  },
  {
    "key": "kit.shortcuts.copilot",
    "type": "string",
    "description": "Kit reference (registry reference, oci:// or git+ URL, or absolute path) that `sbx run copilot` and `sbx create copilot` resolve instead of the default kit for copilot. Applies to local sandboxes only. Unset to restore the default.",
    "default": "",
    "source": "default",
    "value": ""
  },
  {
    "key": "kit.shortcuts.cursor",
    "type": "string",
    "description": "Kit reference (registry reference, oci:// or git+ URL, or absolute path) that `sbx run cursor` and `sbx create cursor` resolve instead of the default kit for cursor. Applies to local sandboxes only. Unset to restore the default.",
    "default": "",
    "source": "default",
    "value": ""
  },
  {
    "key": "kit.shortcuts.devin",
    "type": "string",
    "description": "Kit reference (registry reference, oci:// or git+ URL, or absolute path) that `sbx run devin` and `sbx create devin` resolve instead of the default kit for devin. Applies to local sandboxes only. Unset to restore the default.",
    "default": "",
    "source": "default",
    "value": ""
  },
  {
    "key": "kit.shortcuts.docker-agent",
    "type": "string",
    "description": "Kit reference (registry reference, oci:// or git+ URL, or absolute path) that `sbx run docker-agent` and `sbx create docker-agent` resolve instead of the default kit for docker-agent. Applies to local sandboxes only. Unset to restore the default.",
    "default": "",
    "source": "default",
    "value": ""
  },
  {
    "key": "kit.shortcuts.droid",
    "type": "string",
    "description": "Kit reference (registry reference, oci:// or git+ URL, or absolute path) that `sbx run droid` and `sbx create droid` resolve instead of the default kit for droid. Applies to local sandboxes only. Unset to restore the default.",
    "default": "",
    "source": "default",
    "value": ""
  },
  {
    "key": "kit.shortcuts.kiro",
    "type": "string",
    "description": "Kit reference (registry reference, oci:// or git+ URL, or absolute path) that `sbx run kiro` and `sbx create kiro` resolve instead of the default kit for kiro. Applies to local sandboxes only. Unset to restore the default.",
    "default": "",
    "source": "default",
    "value": ""
  },
  {
    "key": "kit.shortcuts.opencode",
    "type": "string",
    "description": "Kit reference (registry reference, oci:// or git+ URL, or absolute path) that `sbx run opencode` and `sbx create opencode` resolve instead of the default kit for opencode. Applies to local sandboxes only. Unset to restore the default.",
    "default": "",
    "source": "default",
    "value": ""
  },
  {
    "key": "kit.shortcuts.shell",
    "type": "string",
    "description": "Kit reference (registry reference, oci:// or git+ URL, or absolute path) that `sbx run shell` and `sbx create shell` resolve instead of the default kit for shell. Applies to local sandboxes only. Unset to restore the default.",
    "default": "",
    "source": "default",
    "value": ""
  },
  {
    "key": "kit.trustedSigners",
    "type": "json",
    "description": "JSON array of trusted signer policies (key-based {\"key\":path} or keyless {\"issuer\":...,\"identity\":...}). Defaults to Docker employee identities (*@docker.com via https://accounts.google.com).",
    "default": [
      {
        "identityRegexp": "^.*@docker\\.com$",
        "issuer": "https://accounts.google.com"
      }
    ],
    "source": "default",
    "value": [
      {
        "identityRegexp": "^.*@docker\\.com$",
        "issuer": "https://accounts.google.com"
      }
    ]
  },
  {
    "key": "mcp.forceLocalGateway",
    "type": "bool",
    "description": "Force the local MCP gateway even when entitled to the SaaS gateway.",
    "default": false,
    "source": "default",
    "value": false,
    "requiresRestart": true
  },
  {
    "key": "mcp.useServerNamePrefixes",
    "type": "bool",
    "description": "Prefix MCP tool names with their server name (\"<server-name>-<tool-name>\"), for --static-mcp servers and servers attached via the in-process `mcp-add` agent tool or `sbx mcp load`. Reaches local direct backends only; hosted/SaaS control-plane remotes are not yet covered. Recorded as a create-time gateway choice: toggling it does not rename tools in an already-created sandbox's gateway, including across a bare reattach; only a newly created gateway picks up the current value.",
    "default": false,
    "source": "default",
    "value": false
  },
  {
    "key": "model.providers",
    "type": "json",
    "description": "JSON object of inference endpoints for `sbx run --model <model> --provider <id>`, keyed by id, e.g. {\"gpubox\": {\"url\": \"http://gpubox:8000/v1\"}}. Fields: url (required, absolute http(s)), wire (\"openai\" default or \"anthropic\"), apiKeyEnv (variable llmman serve reads the API key from), name.",
    "default": {},
    "source": "default",
    "value": {}
  },
  {
    "key": "model.server.enabled",
    "type": "bool",
    "description": "Run the bundled llmman model server when the daemon starts. `sbx run --model` needs it, except with `--provider ollama`. llmman downloads its inference runtime from the network when it starts; set false to stop it starting after the next daemon restart.",
    "default": true,
    "source": "default",
    "value": true,
    "requiresRestart": true
  },
  {
    "key": "mounts.allowSensitiveState",
    "type": "bool",
    "description": "Allow local mounts overlapping Sandboxes configuration, data, state or credentials, including read-only mounts. Disabled by default. Turning this off blocks new mount access at sandbox creation, mount addition and kit swaps; existing mounts remain usable across exec and restart.",
    "default": false,
    "source": "default",
    "value": false
  },
  {
    "key": "no_proxy",
    "type": "string",
    "description": "No-proxy exception list for sandbox, daemon, and supported CLI host egress (comma-separated hosts, domain suffixes, and CIDRs).",
    "default": "",
    "source": "default",
    "value": "",
    "requiresRestart": true
  },
  {
    "key": "no_proxy.daemon",
    "type": "string",
    "description": "No-proxy exception list for daemon and supported CLI host egress (overrides no_proxy).",
    "default": "",
    "source": "default",
    "value": "",
    "requiresRestart": true
  },
  {
    "key": "no_proxy.sandbox",
    "type": "string",
    "description": "No-proxy exception list for sandbox egress only (overrides no_proxy).",
    "default": "",
    "source": "default",
    "value": "",
    "envVar": "DOCKER_SANDBOXES_NO_PROXY",
    "requiresRestart": true
  },
  {
    "key": "platform.allowExperimentalFeatures",
    "type": "bool",
    "description": "Allow experimental features.",
    "default": true,
    "source": "default",
    "envVar": "DOCKER_SANDBOXES_ALLOW_EXPERIMENTAL_FEATURES",
    "value": true
  },
  {
    "key": "platform.images.registryMirror",
    "type": "string",
    "description": "Registry mirror host for Docker Hub-resolving template and kit images (e.g. \"artifactory.corp/docker-remote\"). A bare host that is not a loopback or wildcard address also mirrors Docker Hub pulls made inside the sandbox, provided the sandbox trusts its certificate. A localhost or loopback mirror is used without certificate verification, potentially over plaintext HTTP, and receives any credential stored for that registry, so on a host shared with other users use a mirror that is not on loopback. Empty disables mirroring.",
    "default": "",
    "source": "default",
    "value": ""
  },
  {
    "key": "platform.images.useDHI",
    "type": "bool",
    "description": "Use Docker Hardened Image (DHI) equivalents (dhi/sbx-templates) for agent template images.",
    "default": false,
    "source": "default",
    "value": false
  },
  {
    "key": "proxy",
    "type": "string",
    "description": "Upstream proxy for sandbox, daemon, and supported CLI host egress (URL, PAC source, \"system\", or \"direct\"; empty = automatic: HTTP(S)_PROXY if set, otherwise the host OS proxy).",
    "default": "",
    "source": "default",
    "value": "",
    "requiresRestart": true
  },
  {
    "key": "proxy.daemon",
    "type": "string",
    "description": "Upstream proxy for daemon and supported CLI host egress (overrides proxy).",
    "default": "",
    "source": "default",
    "value": "",
    "requiresRestart": true
  },
  {
    "key": "proxy.integratedAuth",
    "type": "bool",
    "description": "Enable integrated NTLM/Kerberos authentication (Windows SSPI) for sandbox, daemon, and supported CLI host egress.",
    "default": false,
    "source": "default",
    "value": false,
    "requiresRestart": true
  },
  {
    "key": "proxy.sandbox",
    "type": "string",
    "description": "Upstream proxy for sandbox egress only (overrides proxy).",
    "default": "",
    "source": "default",
    "value": "",
    "envVar": "DOCKER_SANDBOXES_PROXY",
    "requiresRestart": true
  },
  {
    "key": "proxy.sshDirect",
    "type": "bool",
    "description": "Dial the cloud SSH gateway directly instead of through the proxy selected for CLI host egress.",
    "default": false,
    "source": "default",
    "value": false
  },
  {
    "key": "sandbox.disk.dockerVolume",
    "type": "string",
    "description": "Size of a sandbox's /var/lib/docker volume (minimum 512 MiB; e.g. \"10g\"). Applies to sandboxes created after the change; existing volumes are never resized. Set DOCKER_SANDBOXES_DOCKER_SIZE to override one sandbox.",
    "default": "10g",
    "source": "default",
    "value": "10g"
  },
  {
    "key": "sandbox.fuse",
    "type": "bool",
    "description": "Expose /dev/fuse and grant SYS_ADMIN for mounting FUSE filesystems in new local sandboxes. An environment file can disable access for one sandbox. Changes affect only newly created sandboxes; existing sandboxes retain their configuration.",
    "default": true,
    "source": "default",
    "value": true
  },
  {
    "key": "secret.allowPlaintextHTTP",
    "type": "string",
    "description": "Plaintext HTTP requests that host credentials are injected into: \"none\" (HTTPS only), \"localhost\" (also http://localhost and http://host.docker.internal), or \"all\" (any HTTP request). Registry credentials, OAuth token exchanges and Docker sign-in tokens always require HTTPS. Anything on the network path of a plaintext request, including an upstream proxy it is routed through, can read the credential.",
    "default": "none",
    "source": "default",
    "value": "none"
  },
  {
    "key": "secret.custom.defaultHeaders",
    "type": "json",
    "description": "JSON array of the request headers a custom secret stored without --header is substituted into (e.g. [\"Authorization\", \"X-Api-Key\"]). Use [] to substitute such secrets nowhere, so each must name its header with --header. Host, Content-Length, Transfer-Encoding, Trailer, Accept-Encoding, Proxy-Authorization, Proxy-Authenticate, Proxy-Connection, Connection, Keep-Alive, Upgrade and Te are not allowed: the proxy sets, removes or refuses them, so a secret in one never reaches the upstream.",
    "default": [
      "Authorization",
      "X-Api-Key",
      "Api-Key",
      "X-Auth-Token",
      "Private-Token",
      "X-Goog-Api-Key",
      "DD-API-KEY"
    ],
    "source": "default",
    "value": [
      "Authorization",
      "X-Api-Key",
      "Api-Key",
      "X-Auth-Token",
      "Private-Token",
      "X-Goog-Api-Key",
      "DD-API-KEY"
    ]
  },
  {
    "key": "skills.defaultMode",
    "type": "string",
    "description": "Default for an omitted --skills flag or sbx.yaml `skills:` key: \"off\", \"readonly\", or \"readwrite\". Applies to sandboxes created after the change; existing sandboxes' mounts are never retroactively changed.",
    "default": "readonly",
    "source": "default",
    "value": "readonly"
  },
  {
    "key": "ssh.agentForwardingEnabled",
    "type": "bool",
    "description": "Allow sandboxes to list SSH agent keys and sign, but not add, remove or lock keys. Disabling blocks new agent connections; existing connections remain active. After enabling, restart the daemon, then restart sandboxes that started with forwarding disabled.",
    "default": true,
    "source": "default",
    "value": true,
    "requiresRestart": true
  },
  {
    "key": "ssh.agentSocketPath",
    "type": "string",
    "description": "Optional fixed host SSH agent socket path. Empty uses each client's current SSH_AUTH_SOCK, or the native Windows OpenSSH agent pipe when that variable is unset. Existing forwarders require a daemon restart after changes.",
    "default": "",
    "source": "default",
    "value": "",
    "requiresRestart": true
  },
  {
    "key": "ssh.autoCreate",
    "type": "bool",
    "description": "Create a sandbox on SSH connect when it does not exist.",
    "default": false,
    "source": "unavailable",
    "requiresRestart": true,
    "error": "administrator settings are unavailable; if you are not signed in, run 'sbx login', then retry"
  },
  {
    "key": "ssh.defaultAgent",
    "type": "string",
    "description": "Built-in agent used for SSH auto-created sandboxes.",
    "default": "shell",
    "source": "unavailable",
    "requiresRestart": true,
    "error": "administrator settings are unavailable; if you are not signed in, run 'sbx login', then retry"
  },
  {
    "key": "ssh.defaultTemplate",
    "type": "string",
    "description": "Template image override for SSH auto-created sandboxes (agent default if empty).",
    "default": "",
    "source": "unavailable",
    "requiresRestart": true,
    "error": "administrator settings are unavailable; if you are not signed in, run 'sbx login', then retry"
  },
  {
    "key": "ssh.workspaceRoot",
    "type": "string",
    "description": "Host directory holding SSH auto-created sandbox workspaces (empty = mount-less, container-internal).",
    "default": "",
    "source": "unavailable",
    "requiresRestart": true,
    "error": "administrator settings are unavailable; if you are not signed in, run 'sbx login', then retry"
  },
  {
    "key": "telemetry.disabled",
    "type": "bool",
    "description": "Disable telemetry. SBX_NO_TELEMETRY=1 also disables telemetry.",
    "default": false,
    "source": "default",
    "value": false,
    "requiresRestart": true
  },
  {
    "key": "tls.allowNegativeSerial",
    "type": "bool",
    "description": "Accept server certificates with a negative serial number (needed by some TLS-inspecting proxies).",
    "default": false,
    "source": "default",
    "value": false,
    "envVar": "DOCKER_SANDBOXES_TLS_ALLOW_NEGATIVE_SERIAL",
    "requiresRestart": true
  },
  {
    "key": "tls.postQuantumKeyExchange",
    "type": "bool",
    "description": "Offer post-quantum (ML-KEM) key exchange in TLS connections. Turn off if a firewall or TLS-inspecting proxy drops sbx's connections.",
    "default": true,
    "source": "default",
    "value": true,
    "requiresRestart": true
  }
];
