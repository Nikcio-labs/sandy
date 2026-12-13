import { invoke } from "./transport";

export type McpServerKindDto = "remote" | "manifest" | "command";

export interface McpServerDto {
  name: string;
  transport: string;
  status: string;
}

export interface McpEnvVarDto {
  key: string;
  value: string;
}

export interface McpInputDto {
  name: string;
  kind: McpServerKindDto;
  url: string;
  command: string;
  args: string[];
  dir: string;
  env: McpEnvVarDto[];
  skipAuth: boolean;
  clientId: string;
  remote?: {
    metadata: string;
    resource: string;
    scopes: string[];
    noScope: boolean;
    callbackPort: number | null;
    identityHeaders: boolean;
    disableHttp2: boolean;
    headers: McpEnvVarDto[];
    clientSecret: string;
  };
}

/** The `sbx mcp inspect` metadata used to identify a saved registration. */
export interface McpServerDetailsDto {
  url: string | null;
  registryUrl: string | null;
  image: string | null;
  command: string[];
}

/** The gateway state `sbx inspect` reports for one sandbox. */
export interface SandboxMcpDto {
  mode: string | null;
  servers: string[] | null;
}

/** Local sandboxes with a registration attached, plus stopped and unreadable ones. */
export interface ServerSandboxesDto {
  sandboxes: { name: string; state: string }[];
  stopped?: number;
  unchecked: number;
}

export const listMcpServers = () => invoke<McpServerDto[]>("mcp_servers");
export const inspectMcpServer = (name: string) =>
  invoke<McpServerDetailsDto>("inspect_mcp_server", { name });
export const inspectSandboxMcp = (sandbox: string) =>
  invoke<SandboxMcpDto>("inspect_sandbox_mcp", { sandbox });
export const mcpServerSandboxes = (name: string) =>
  invoke<ServerSandboxesDto>("mcp_server_sandboxes", { name });
export const addMcpServer = (input: McpInputDto) => invoke<void>("add_mcp_server", { input });
export const removeMcpServer = (name: string) => invoke<void>("remove_mcp_server", { name });
export const authorizeMcpServer = (name: string) => invoke<void>("authorize_mcp_server", { name });
export const loadMcpServer = (name: string, sandbox: string) =>
  invoke<void>("load_mcp_server", { name, sandbox });
export const unloadMcpServer = (name: string, sandbox: string) =>
  invoke<void>("unload_mcp_server", { name, sandbox });
