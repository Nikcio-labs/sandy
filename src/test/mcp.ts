import type { McpInputDto, McpServerDetailsDto, McpServerDto } from "../domain/ipc/mcp";
import { mcpServersResponse } from "./fixtures";
import type { TauriMock } from "./tauri-mock";

const SEEDED_DETAILS: Record<string, McpServerDetailsDto> = {
  notion: {
    url: "https://mcp.notion.com/mcp",
    registryUrl: null,
    image: null,
    command: [],
  },
  linear: {
    url: "https://mcp.linear.app/mcp",
    registryUrl: null,
    image: null,
    command: [],
  },
  filesystem: {
    url: null,
    registryUrl: null,
    image: null,
    command: ["npx", "-y", "@modelcontextprotocol/server-filesystem", "/workspace"],
  },
};

type SandboxAttachment = {
  mode: string;
  servers: Set<string>;
};

export type McpHandlers = {
  /** Record the registrations a newly created sandbox starts with. */
  attach(sandbox: string, servers: readonly string[]): void;
};

/**
 * Stateful browser-mode handlers for MCP registration and sandbox loading.
 * Registration input may carry secret environment values, so only the fields
 * needed by the list surface are kept in fixture state.
 */
export function mcpHandlers(
  mock: TauriMock,
  sandboxState: (name: string) => string | undefined = (name) =>
    name === "web" ? "running" : name === "experiments" ? "stopped" : "running",
): McpHandlers {
  const servers = new Map<string, McpServerDto>(
    mcpServersResponse.map((server) => [server.name, { ...server }]),
  );
  const details = new Map<string, McpServerDetailsDto>(
    Object.entries(SEEDED_DETAILS).map(([name, info]) => [
      name,
      { ...info, command: [...info.command] },
    ]),
  );
  const attachments = new Map<string, SandboxAttachment>([
    // The running web fixture starts in dynamic mode with notion attached,
    // independently of the host registration list.
    ["web", { mode: "dynamic", servers: new Set(["notion"]) }],
  ]);

  const requireServer = (name: string): McpServerDto => {
    const server = servers.get(name);
    if (!server) throw new Error(`MCP server "${name}" not found`);
    return server;
  };

  mock.handle("mcp_servers", () => [...servers.values()].map((server) => ({ ...server })));

  mock.handle("inspect_mcp_server", (args) => {
    const name = String(args.name);
    requireServer(name);
    const info = details.get(name);
    return info
      ? { ...info, command: [...info.command] }
      : { url: null, registryUrl: null, image: null, command: [] };
  });

  mock.handle("inspect_sandbox_mcp", (args) => {
    const attachment = attachments.get(String(args.sandbox));
    return attachment
      ? { mode: attachment.mode, servers: [...attachment.servers] }
      : { mode: null, servers: null };
  });

  mock.handle("mcp_server_sandboxes", (args) => {
    const name = String(args.name);
    const sandboxes = [...attachments.entries()]
      .filter(([, attachment]) => attachment.servers.has(name))
      .map(([sandbox]) => ({ name: sandbox, state: sandboxState(sandbox) ?? "unknown" }))
      .sort((left, right) => left.name.localeCompare(right.name));
    return { sandboxes, stopped: 0, unchecked: 0 };
  });

  mock.handle("add_mcp_server", (args) => {
    const input = args.input as McpInputDto;
    if (servers.has(input.name)) {
      throw new Error("That server is already registered. Remove it before adding it again.");
    }
    const local = input.kind !== "remote";
    servers.set(input.name, {
      name: input.name,
      transport: local ? "local stdio" : "remote http",
      status:
        local ||
        !input.skipAuth ||
        input.remote?.headers.some((header) => header.key.toLowerCase() === "authorization")
          ? "ready"
          : "needs-auth",
    });
    details.set(input.name, {
      url: input.kind === "remote" ? input.url : null,
      registryUrl: input.kind === "manifest" ? input.url : null,
      image: null,
      command: input.kind === "command" ? [input.command, ...input.args] : [],
    });
  });

  mock.handle("remove_mcp_server", (args) => {
    const name = String(args.name);
    requireServer(name);
    // Removing a registration does not detach it from sandboxes that already
    // loaded it, matching the CLI.
    servers.delete(name);
    details.delete(name);
  });

  mock.handle("authorize_mcp_server", (args) => {
    requireServer(String(args.name)).status = "ready";
  });

  mock.handle("load_mcp_server", (args) => {
    const name = String(args.name);
    requireServer(name);
    const sandbox = String(args.sandbox);
    const attachment = attachments.get(sandbox) ?? {
      mode: "dynamic",
      servers: new Set<string>(),
    };
    attachment.servers.add(name);
    attachments.set(sandbox, attachment);
  });

  mock.handle("unload_mcp_server", (args) => {
    const name = String(args.name);
    const attachment = attachments.get(String(args.sandbox));
    // An attachment can outlive its host registration, and unloading detaches
    // by the sandbox's saved name rather than the registration definition.
    if (attachment?.servers.delete(name)) return;
    requireServer(name);
  });

  return {
    attach: (sandbox, names) => {
      attachments.set(sandbox, { mode: "dynamic", servers: new Set(names) });
    },
  };
}
