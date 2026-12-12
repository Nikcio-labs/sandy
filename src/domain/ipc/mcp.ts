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
}

export const listMcpServers = () => invoke<McpServerDto[]>("mcp_servers");
export const addMcpServer = (input: McpInputDto) => invoke<void>("add_mcp_server", { input });
export const removeMcpServer = (name: string) => invoke<void>("remove_mcp_server", { name });
export const authorizeMcpServer = (name: string) =>
  invoke<void>("authorize_mcp_server", { name });
export const loadMcpServer = (name: string, sandbox: string) =>
  invoke<void>("load_mcp_server", { name, sandbox });
export const unloadMcpServer = (name: string, sandbox: string) =>
  invoke<void>("unload_mcp_server", { name, sandbox });
