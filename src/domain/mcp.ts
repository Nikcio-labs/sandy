import { shareInFlight } from "./inFlight";
import * as mcpIpc from "./ipc/mcp";
import type {
  McpInputDto,
  McpServerDetailsDto,
  McpServerDto,
  SandboxMcpDto,
  ServerSandboxesDto,
} from "./ipc/mcp";

/**
 * How a server is registered: a remote endpoint, a manifest URL discovered
 * from a registry, or a local command run on the host.
 */
export type McpServerKind = "remote" | "manifest" | "command";

export interface McpServer {
  name: string;
  transport: string;
  status: string;
}

export interface McpEnvVar {
  key: string;
  value: string;
}

export interface McpRemoteSettings {
  metadata: string;
  resource: string;
  scopes: string[];
  noScope: boolean;
  callbackPort: number | null;
  identityHeaders: boolean;
  disableHttp2: boolean;
  headers: McpEnvVar[];
  clientSecret: string;
}

export interface McpInput {
  name: string;
  kind: McpServerKind;
  url: string;
  command: string;
  args: string[];
  dir: string;
  env: McpEnvVar[];
  skipAuth: boolean;
  clientId: string;
  remote?: McpRemoteSettings;
}

/** Metadata reported by `sbx mcp inspect` for one host registration. */
export interface McpServerDetails {
  url: string | null;
  registryUrl: string | null;
  image: string | null;
  command: string[];
}

/** How a sandbox's MCP gateway starts and which registrations are attached. */
export interface SandboxMcp {
  mode: string | null;
  servers: string[] | null;
}

/** Sandboxes a host registration is attached to, plus stopped and unreadable ones. */
export interface ServerSandboxes {
  sandboxes: { name: string; state: string }[];
  stopped: number;
  unchecked: number;
}

export function toMcpServer(dto: McpServerDto): McpServer {
  return {
    name: dto.name,
    transport: dto.transport,
    status: dto.status,
  };
}

export function toMcpServerDetails(dto: McpServerDetailsDto): McpServerDetails {
  return {
    url: dto.url || null,
    registryUrl: dto.registryUrl || null,
    image: dto.image || null,
    command: Array.isArray(dto.command) ? [...dto.command] : [],
  };
}

export function toSandboxMcp(dto: SandboxMcpDto): SandboxMcp {
  return {
    mode: dto.mode,
    servers: dto.servers ? [...dto.servers] : null,
  };
}

export function toServerSandboxes(dto: ServerSandboxesDto): ServerSandboxes {
  return {
    sandboxes: dto.sandboxes.map(({ name, state }) => ({ name, state })),
    stopped: dto.stopped ?? 0,
    unchecked: dto.unchecked ?? 0,
  };
}

export function toMcpInputDto(input: McpInput): McpInputDto {
  return {
    name: input.name,
    kind: input.kind,
    url: input.url,
    command: input.command,
    args: [...input.args],
    dir: input.dir,
    env: input.env.map((entry) => ({ key: entry.key, value: entry.value })),
    skipAuth: input.skipAuth,
    clientId: input.clientId,
    ...(input.remote && {
      remote: {
        metadata: input.remote.metadata,
        resource: input.remote.resource,
        scopes: [...input.remote.scopes],
        noScope: input.remote.noScope,
        callbackPort: input.remote.callbackPort,
        identityHeaders: input.remote.identityHeaders,
        disableHttp2: input.remote.disableHttp2,
        headers: input.remote.headers.map(({ key, value }) => ({ key, value })),
        clientSecret: input.remote.clientSecret,
      },
    }),
  };
}

// Like the other list reads, a StrictMode double mount must not run the same
// CLI listing twice.
export const listMcpServers = shareInFlight(async () =>
  (await mcpIpc.listMcpServers()).map(toMcpServer),
);

export const inspectMcpServer = async (name: string): Promise<McpServerDetails> =>
  toMcpServerDetails(await mcpIpc.inspectMcpServer(name));

export const inspectSandboxMcp = async (sandbox: string): Promise<SandboxMcp> =>
  toSandboxMcp(await mcpIpc.inspectSandboxMcp(sandbox));

export const listMcpServerSandboxes = async (name: string): Promise<ServerSandboxes> =>
  toServerSandboxes(await mcpIpc.mcpServerSandboxes(name));

export const addMcpServer = (input: McpInput) => mcpIpc.addMcpServer(toMcpInputDto(input));
export const removeMcpServer = (name: string) => mcpIpc.removeMcpServer(name);
export const authorizeMcpServer = (name: string) => mcpIpc.authorizeMcpServer(name);
export const loadMcpServer = (name: string, sandbox: string) => mcpIpc.loadMcpServer(name, sandbox);
export const unloadMcpServer = (name: string, sandbox: string) =>
  mcpIpc.unloadMcpServer(name, sandbox);
