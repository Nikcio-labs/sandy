import type { McpInputDto, McpServerDto } from "../domain/ipc/mcp";
import { mcpServersResponse } from "./fixtures";
import type { TauriMock } from "./tauri-mock";

/**
 * Stateful browser-mode handlers for MCP registration and sandbox loading.
 * Registration input may carry secret environment values, so only the fields
 * needed by the list surface are kept in fixture state.
 */
export function mcpHandlers(mock: TauriMock): void {
  const servers = new Map<string, McpServerDto>(
    mcpServersResponse.map((server) => [server.name, { ...server }]),
  );
  const loaded = new Map<string, Set<string>>();

  const requireServer = (name: string): McpServerDto => {
    const server = servers.get(name);
    if (!server) throw new Error(`MCP server "${name}" not found`);
    return server;
  };

  mock.handle("mcp_servers", () => [...servers.values()].map((server) => ({ ...server })));

  mock.handle("add_mcp_server", (args) => {
    const input = args.input as McpInputDto;
    if (servers.has(input.name)) {
      throw new Error("That server is already registered. Remove it before adding it again.");
    }
    const local = input.kind !== "remote";
    servers.set(input.name, {
      name: input.name,
      transport: local ? "stdio" : "remote",
      status: local || !input.skipAuth ? "ready" : "authorization_required",
    });
  });

  mock.handle("remove_mcp_server", (args) => {
    const name = String(args.name);
    requireServer(name);
    servers.delete(name);
  });

  mock.handle("authorize_mcp_server", (args) => {
    requireServer(String(args.name)).status = "ready";
  });

  mock.handle("load_mcp_server", (args) => {
    const name = String(args.name);
    requireServer(name);
    const sandbox = String(args.sandbox);
    const names = loaded.get(sandbox) ?? new Set<string>();
    names.add(name);
    loaded.set(sandbox, names);
  });

  mock.handle("unload_mcp_server", (args) => {
    const name = String(args.name);
    requireServer(name);
    const names = loaded.get(String(args.sandbox));
    names?.delete(name);
  });
}
