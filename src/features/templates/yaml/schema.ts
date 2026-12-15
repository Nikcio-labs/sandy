/**
 * JSON Schema (Draft 2020-12) and domain metadata for Docker Sandboxes
 * environment files (`sbxenv.yaml`, schemaVersion "1").
 *
 * Reference: https://docs.docker.com/ai/sandboxes/configuration/environment-files/
 */

export interface JsonSchemaNode {
  $schema?: string;
  $id?: string;
  $ref?: string;
  $defs?: Record<string, JsonSchemaNode>;
  title?: string;
  description?: string;
  type?: string | string[];
  const?: string | number | boolean | null;
  enum?: readonly (string | number | boolean)[];
  default?: unknown;
  minimum?: number;
  maximum?: number;
  pattern?: string;
  required?: readonly string[];
  additionalProperties?: boolean | JsonSchemaNode;
  propertyNames?: { pattern?: string };
  properties?: Record<string, JsonSchemaNode>;
  items?: JsonSchemaNode;
  oneOf?: readonly JsonSchemaNode[];
  not?: JsonSchemaNode;
}

export const SBXENV_DOCS_URL =
  "https://docs.docker.com/ai/sandboxes/configuration/environment-files/";

export const SBXENV_JSON_SCHEMA: JsonSchemaNode = {
  $schema: "https://json-schema.org/draft/2020-12/schema",
  $id: "sbxenv.schema.json",
  title: "sbxenv.yaml (schemaVersion 1)",
  description:
    "Declarative configuration for a Docker Sandbox environment, capturing agent, kits, workspaces, resources, credentials, MCP servers, ports, and host lifecycle commands.",
  type: "object",
  required: ["schemaVersion", "agent"],
  additionalProperties: false,
  properties: {
    schemaVersion: {
      const: "1",
      description: 'Environment file schema version. The supported value is "1".',
    },
    name: {
      type: "string",
      description:
        "Sandbox name and secret scope (overridden by --name). Defaults to <agent>-<workspace-basename>.",
    },
    agent: {
      type: "string",
      description: "Built-in coding agent (e.g. claude, codex, shell) or the name of an agent kit.",
    },
    entrypoint: {
      type: ["array", "null"],
      items: { type: "string" },
      description:
        "Launch executable and fixed arguments for `sbx env run`. Set null to inherit or [] to clear.",
    },
    cmd: {
      type: ["array", "null"],
      items: { type: "string" },
      description:
        "Default arguments appended to entrypoint; arguments after `--` replace this list. Set null to inherit or [] to clear.",
    },
    args: {
      type: "object",
      description:
        "Parameterized inputs referenced elsewhere as `${{ env.args.NAME }}`. Each entry must declare either `default` or `required: true`.",
      propertyNames: { pattern: "^[A-Za-z_][A-Za-z0-9_-]*$" },
      additionalProperties: {
        type: "object",
        additionalProperties: false,
        description: "Parameter declaration for `--env-arg NAME=VALUE`.",
        properties: {
          default: {
            type: "string",
            description: "Fallback value used when the argument is not supplied on the command line.",
          },
          required: {
            type: "boolean",
            default: false,
            description: "Require the caller to supply this argument.",
          },
          description: {
            type: "string",
            description: "Explanation shown in `sbx env` command output.",
          },
          enum: {
            type: "array",
            items: { type: "string" },
            description: "Allowed values for the argument. Cannot be combined with `pattern`.",
          },
          pattern: {
            type: "string",
            description:
              "Go (RE2) regular expression matched against the complete argument value. Cannot be combined with `enum`.",
          },
        },
        oneOf: [
          { required: ["default"], not: { required: ["required"] } },
          {
            required: ["required"],
            properties: { required: { const: true } },
            not: { required: ["default"] },
          },
        ],
        not: { required: ["enum", "pattern"] },
      },
    },
    kits: {
      type: "array",
      description:
        "Software kits to install at creation: OCI references, `git+https://` / `git+ssh://` URLs, local directories, or `.zip` archives.",
      items: {
        oneOf: [
          {
            type: "string",
            description: "Kit reference (OCI image, Git URL, relative/absolute directory, or .zip).",
          },
          {
            type: "object",
            required: ["source"],
            additionalProperties: false,
            description: "Kit reference with argument values.",
            properties: {
              source: {
                type: "string",
                description: "Kit reference (OCI, Git URL, local directory, or .zip archive).",
              },
              args: {
                type: "object",
                additionalProperties: { type: ["string", "number", "boolean"] },
                description: "Map of kit argument names to values.",
              },
            },
          },
        ],
      },
    },
    workspace: {
      description:
        "Primary host directory mounted into the sandbox. Required when `additionalWorkspaces` is declared; omit only for a mountless sandbox, pass a path string, or use `{ path, clone }` for clone mode.",
      oneOf: [
        {
          type: "string",
          description:
            "Primary workspace path. Relative paths resolve from the declaring environment file's directory.",
        },
        {
          type: "object",
          required: ["path"],
          additionalProperties: false,
          description: "Primary workspace configuration with optional clone mode.",
          properties: {
            path: {
              type: "string",
              description:
                "Workspace directory. Relative paths resolve from the declaring file's directory.",
            },
            clone: {
              type: "boolean",
              default: false,
              description: "Use a private clone, equivalent to `sbx create --clone`.",
            },
          },
        },
      ],
    },
    additionalWorkspaces: {
      type: "array",
      description:
        "Extra host directories mounted alongside the primary workspace. Requires a `workspace:` in the same file; Docker Sandboxes rejects additional workspaces without one.",
      items: {
        type: "object",
        required: ["path"],
        additionalProperties: false,
        description: "Additional host workspace mount.",
        properties: {
          path: {
            type: "string",
            description: "Host directory to mount (relative to the environment file's directory).",
          },
          target: {
            type: "string",
            description:
              "Absolute POSIX path inside the sandbox (defaults to the host path when omitted).",
          },
          readOnly: {
            type: "boolean",
            default: false,
            description: "Mount the directory read-only inside the sandbox.",
          },
        },
      },
    },
    mounts: {
      type: "object",
      additionalProperties: { type: "string" },
      description:
        "Map of kit-declared sandbox host-mount paths to existing host directories (local sandboxes only).",
    },
    env: {
      type: "object",
      additionalProperties: { type: "string" },
      description:
        "Environment variables injected into the sandbox. Use `${{ env.args.NAME }}` for parameterization.",
    },
    sandboxOptions: {
      type: "object",
      additionalProperties: false,
      description: "Create-time sandbox resource limits and runtime options.",
      properties: {
        template: {
          type: "string",
          description: "Custom sandbox template image.",
        },
        memory: {
          type: "string",
          description: "Memory limit, such as `8g` or `512m`.",
        },
        cpus: {
          type: "integer",
          minimum: 0,
          default: 0,
          description: "Number of CPUs. `0` selects the host default.",
        },
        pullPolicy: {
          enum: ["always", "missing", "never"],
          default: "always",
          description: "Image pull policy: `always`, `missing`, or `never`.",
        },
        profile: {
          type: "string",
          description: "Governance profile name.",
        },
        skills: {
          enum: ["off", "readonly", "readwrite"],
          description: "Shared agent skills store access: `off`, `readonly`, or `readwrite`.",
        },
        display: {
          type: "boolean",
          default: false,
          description: "Provision a display socket for graphical applications.",
        },
        fuse: {
          type: "boolean",
          description: "Mount FUSE filesystems (defaults to the `sandbox.fuse` setting; local only).",
        },
        gpu: {
          type: "boolean",
          default: false,
          description: "Pass the host GPU through to the sandbox.",
        },
        usb: {
          type: "array",
          items: { type: "string" },
          description: "USB device selectors to pass through to the sandbox.",
        },
        writableEnvFiles: {
          type: "boolean",
          default: false,
          description:
            "Allow the sandbox to write to shared environment files (local only; use only when you trust the agent).",
        },
      },
    },
    secrets: {
      type: "object",
      description:
        "Service credentials stored at the sandbox scope. Each service must set exactly one of `value`, `ref`, or `command`.",
      additionalProperties: {
        type: "object",
        additionalProperties: false,
        description: "Secret source configuration.",
        properties: {
          value: {
            type: "string",
            description:
              "Literal secret value (visible to anyone reading this file; prefer `ref` or `command`).",
          },
          ref: {
            type: "string",
            description: "Vault URI, such as `op://Private/Anthropic/api-key`.",
          },
          command: {
            type: "string",
            description: "Host shell command whose standard output becomes the secret value.",
          },
          snapshot: {
            type: "boolean",
            default: false,
            description:
              "Resolve `ref` or `command` once on the host and store as a literal (cannot combine with `refresh` or `noVerify`).",
          },
          refresh: {
            type: "string",
            description: "Resolution policy for `ref` or `command`, such as `on-demand` or `55m`.",
          },
          backend: {
            enum: ["sdk", "cli"],
            description: "Resolver backend for `ref`: `sdk` or `cli`.",
          },
          noVerify: {
            type: "boolean",
            default: false,
            description: "Skip verifying that `ref` or `command` resolves during provisioning.",
          },
        },
        oneOf: [{ required: ["value"] }, { required: ["ref"] }, { required: ["command"] }],
      },
    },
    bindings: {
      type: "object",
      description:
        "Approved credential injection domains per service, merged into global `credentials.yaml`.",
      additionalProperties: {
        type: "object",
        additionalProperties: false,
        description: "Credential injection approvals for a service.",
        properties: {
          apiKey: { $ref: "#/$defs/domains", description: "API key injection domains." },
          oauth: { $ref: "#/$defs/domains", description: "OAuth credential injection domains." },
        },
      },
    },
    registries: {
      type: "object",
      description: "OCI registry pull credentials keyed by registry hostname (e.g. `ghcr.io`).",
      additionalProperties: {
        type: "object",
        required: ["secret"],
        additionalProperties: false,
        description: "Pull credentials for one registry host.",
        properties: {
          secret: {
            $ref: "#/$defs/secretSource",
            description: "Token or password source (`value`, `ref`, or `command`).",
          },
          username: {
            $ref: "#/$defs/secretSource",
            description: "Optional username source. Omit for token-only registries such as GHCR.",
          },
        },
      },
    },
    mcp: {
      type: "object",
      additionalProperties: false,
      description: "MCP gateway server registrations attached to the sandbox.",
      properties: {
        servers: {
          type: "array",
          description: "MCP servers to register and attach.",
          items: {
            type: "object",
            required: ["name"],
            additionalProperties: false,
            description: "Remote (`url`) or local stdio (`command`) MCP server.",
            properties: {
              name: {
                type: "string",
                description: "Server name.",
              },
              url: {
                type: "string",
                description: "Remote server URL, registry reference, or OCI reference.",
              },
              command: {
                type: "string",
                description: "Host executable command for a local stdio server.",
              },
              args: {
                type: "array",
                items: { type: "string" },
                description: "Arguments passed to `command` (local stdio servers only).",
              },
            },
            oneOf: [{ required: ["url"] }, { required: ["command"] }],
          },
        },
      },
    },
    ports: {
      type: "array",
      description: "Sandbox ports published to the host at creation time.",
      items: {
        type: "object",
        required: ["sandbox"],
        additionalProperties: false,
        description: "Port mapping from sandbox to host.",
        properties: {
          sandbox: {
            type: "integer",
            minimum: 1,
            maximum: 65535,
            description: "Sandbox port number (1–65535).",
          },
          host: {
            type: "integer",
            minimum: 1,
            maximum: 65535,
            description: "Host port number (1–65535). Omit for an ephemeral host port.",
          },
          protocol: {
            enum: ["tcp", "tcp4", "tcp6", "udp", "udp4", "udp6"],
            default: "tcp4",
            description:
              "Transport protocol (`tcp`, `tcp4`, `tcp6`, `udp`, `udp4`, `udp6`). Defaults to `tcp4` (or `tcp6` for IPv6 `hostIP`).",
          },
          hostIP: {
            type: "string",
            description: "Host interface IP to bind (defaults to loopback).",
          },
        },
      },
    },
    lifecycle: {
      type: "object",
      additionalProperties: false,
      description: "Host commands executed with your user privileges at sandbox lifecycle points.",
      properties: {
        initialize: {
          $ref: "#/$defs/commands",
          description: "Runs before other create or run actions on every create and run.",
        },
        postCreate: {
          $ref: "#/$defs/commands",
          description: "Runs once after a new sandbox is created (skipped on resume).",
        },
        preRemove: {
          $ref: "#/$defs/commands",
          description: "Runs after removal approval and before resources are deleted.",
        },
      },
    },
  },
  $defs: {
    domains: {
      type: "object",
      required: ["domains"],
      additionalProperties: false,
      properties: {
        domains: {
          type: "array",
          items: { type: "string" },
          description: "Hostnames approved for credential injection (e.g. `api.github.com`).",
        },
      },
    },
    secretSource: {
      type: "object",
      additionalProperties: false,
      properties: {
        value: {
          type: "string",
          description: "Literal secret value (prefer `ref` or `command`).",
        },
        ref: {
          type: "string",
          description: "Vault URI, such as `op://Vault/Item/field`.",
        },
        command: {
          type: "string",
          description: "Host shell command whose stdout provides the value.",
        },
      },
      oneOf: [{ required: ["value"] }, { required: ["ref"] }, { required: ["command"] }],
    },
    commands: {
      type: "array",
      items: {
        type: "object",
        required: ["command"],
        additionalProperties: false,
        description: "Host shell command entry.",
        properties: {
          name: {
            type: "string",
            description: "Display label shown in plan and progress output (defaults to command text).",
          },
          command: {
            type: "string",
            description: "Shell command run on the host.",
          },
          workdir: {
            type: "string",
            description:
              "Host working directory (defaults to project directory; relative paths resolve from the first file's directory).",
          },
          timeout: {
            type: "string",
            description: "Maximum runtime duration, such as `90s` or `5m`.",
          },
        },
      },
    },
  },
};

export interface BuiltinAgentMeta {
  name: string;
  description: string;
}

export const BUILTIN_AGENTS: readonly BuiltinAgentMeta[] = [
  { name: "claude", description: "Claude Code built-in agent" },
  { name: "codex", description: "OpenAI Codex built-in agent" },
  { name: "copilot", description: "GitHub Copilot built-in agent" },
  { name: "cursor", description: "Cursor built-in agent" },
  { name: "devin", description: "Devin built-in agent" },
  { name: "docker-agent", description: "Docker Agent built-in workload" },
  { name: "droid", description: "Factory Droid built-in agent" },
  { name: "gemini", description: "Gemini CLI built-in agent" },
  { name: "kiro", description: "Kiro built-in agent" },
  { name: "opencode", description: "OpenCode built-in agent" },
  { name: "shell", description: "Interactive shell sandbox workload" },
];

export interface LifecycleEnvVar {
  name: string;
  description: string;
}

export const LIFECYCLE_ENV_VARS: readonly LifecycleEnvVar[] = [
  { name: "SBX_SANDBOX_NAME", description: "Resolved sandbox name, including any --name override" },
  { name: "SBX_AGENT", description: "Resolved agent name" },
  { name: "SBX_WORKSPACE", description: "Primary host workspace path (empty when mountless)" },
  { name: "SBX_LIFECYCLE_PHASE", description: "Current phase: initialize, postCreate, or preRemove" },
  { name: "SBX_ENV_DIR", description: "Project directory (default host working directory)" },
  { name: "SBX_ENV_FILE", description: "Absolute path to the last environment file in merge order" },
  { name: "SBX_ENV_FILES", description: "All environment file paths in merge order" },
];

/** Canonical top-level key ordering used by the YAML formatter. */
export const TOP_LEVEL_ORDER: readonly string[] = [
  "schemaVersion",
  "name",
  "agent",
  "entrypoint",
  "cmd",
  "args",
  "workspace",
  "additionalWorkspaces",
  "kits",
  "mounts",
  "env",
  "sandboxOptions",
  "ports",
  "secrets",
  "bindings",
  "registries",
  "mcp",
  "lifecycle",
];

export type PathSegment = string | number;

/** Resolve a `#/$defs/...` reference within `SBXENV_JSON_SCHEMA`. */
export function derefSchema(node: JsonSchemaNode): JsonSchemaNode {
  if (!node.$ref) return node;
  const prefix = "#/$defs/";
  if (!node.$ref.startsWith(prefix)) return node;
  const target = SBXENV_JSON_SCHEMA.$defs?.[node.$ref.slice(prefix.length)];
  if (!target) return node;
  return {
    ...target,
    ...(node.description ? { description: node.description } : {}),
    ...(node.title ? { title: node.title } : {}),
  };
}

/**
 * Walk `SBXENV_JSON_SCHEMA` along a YAML path (keys as strings, sequence items
 * as numbers) and return the matching resolved schema node, if any.
 */
export function resolveSchemaAtPath(path: readonly PathSegment[]): JsonSchemaNode | null {
  let current: JsonSchemaNode = SBXENV_JSON_SCHEMA;
  for (const segment of path) {
    current = derefSchema(current);
    if (typeof segment === "number") {
      if (current.items) {
        current = derefSchema(current.items);
        continue;
      }
      const arrayBranch = current.oneOf?.map(derefSchema).find((branch) => branch.items);
      if (arrayBranch?.items) {
        current = derefSchema(arrayBranch.items);
        continue;
      }
      return null;
    }

    const objectCandidate = pickObjectSchema(current);
    if (!objectCandidate) return null;

    if (objectCandidate.properties && segment in objectCandidate.properties) {
      current = derefSchema(objectCandidate.properties[segment]);
      continue;
    }
    if (
      objectCandidate.additionalProperties &&
      typeof objectCandidate.additionalProperties === "object"
    ) {
      current = derefSchema(objectCandidate.additionalProperties);
      continue;
    }
    return null;
  }
  return derefSchema(current);
}

/** Extract the object branch of a schema node (including inside `oneOf`). */
export function pickObjectSchema(node: JsonSchemaNode): JsonSchemaNode | null {
  const resolved = derefSchema(node);
  if (resolved.properties || typeof resolved.additionalProperties === "object") {
    return resolved;
  }
  if (resolved.oneOf) {
    for (const branch of resolved.oneOf) {
      const candidate = derefSchema(branch);
      if (candidate.properties || typeof candidate.additionalProperties === "object") {
        return candidate;
      }
    }
  }
  return null;
}

/** Format a concise human-readable type label for a schema node. */
export function describeSchemaType(node: JsonSchemaNode): string {
  const resolved = derefSchema(node);
  if (resolved.const !== undefined) return JSON.stringify(resolved.const);
  if (resolved.enum) return resolved.enum.map((v) => String(v)).join(" | ");
  if (resolved.oneOf) {
    const parts = resolved.oneOf.map((branch) => describeSchemaType(branch));
    return [...new Set(parts)].join(" | ");
  }
  if (Array.isArray(resolved.type)) return resolved.type.join(" | ");
  if (resolved.type === "array" && resolved.items) {
    return `${describeSchemaType(resolved.items)}[]`;
  }
  return resolved.type ?? "any";
}
