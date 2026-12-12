/**
 * Import a local stdio server from the JSON shape used by VS Code, Claude
 * Desktop, and the Docker Sandboxes docs. Only one server's fields move into
 * Sandy's own form; credentials are never sent or read anywhere else.
 */
export interface LocalMcpConfig {
  name: string;
  command: string;
  args: string[];
  env: { key: string; value: string }[];
  dir: string;
}

export type LocalMcpConfigResult =
  | { candidates: LocalMcpConfig[]; skipped: string[] }
  | { error: string };

type Json = Record<string, unknown>;

const object = (value: unknown): value is Json =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const primitive = (value: unknown): value is string | number | boolean =>
  typeof value === "string" || typeof value === "number" || typeof value === "boolean";

const localType = (type: unknown) =>
  type === undefined ||
  (typeof type === "string" && ["stdio", "local"].includes(type.toLowerCase()));

export function parseLocalMcpConfig(text: string): LocalMcpConfigResult {
  if (!text.trim()) return { error: "Paste an MCP server configuration first." };

  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return { error: "That is not valid JSON. Paste the server object from your MCP configuration." };
  }
  if (!object(parsed)) {
    return { error: "The configuration must be a JSON object with a server entry." };
  }

  const list = object(parsed.servers)
    ? parsed.servers
    : object(parsed.mcpServers)
      ? parsed.mcpServers
      : null;
  const entries: [string, unknown][] = list
    ? Object.entries(list)
    : [[typeof parsed.name === "string" ? parsed.name : "", parsed]];

  if (list && entries.length === 0) {
    return { error: "The configuration does not contain any servers." };
  }

  const candidates: LocalMcpConfig[] = [];
  const skipped: string[] = [];
  for (const [key, value] of entries) {
    const label = key || (object(value) && typeof value.name === "string" ? value.name : "");
    if (!object(value) || !localType(value.type) || typeof value.command !== "string") {
      if (label) skipped.push(label);
      continue;
    }
    if (!value.command.trim()) {
      return { error: `“${label || "Server"}” has no command.` };
    }
    if (value.args !== undefined && !Array.isArray(value.args)) {
      return { error: `“${label || "Server"}” has malformed arguments.` };
    }
    if (value.env !== undefined && !object(value.env)) {
      return { error: `“${label || "Server"}” has malformed environment variables.` };
    }
    const args = value.args ?? [];
    const env = value.env ?? {};
    if (!args.every(primitive) || !Object.values(env).every(primitive)) {
      return {
        error: `“${label || "Server"}” has arguments or environment values that are not text or numbers.`,
      };
    }
    const dir = typeof value.cwd === "string" ? value.cwd : value.dir;
    if (dir !== undefined && typeof dir !== "string") {
      return { error: `“${label || "Server"}” has an invalid working directory.` };
    }
    const name = label || (typeof value.name === "string" ? value.name : "");
    if (!name) return { error: "The configuration does not name this server." };
    candidates.push({
      name,
      command: value.command,
      args: args.map(String),
      env: Object.entries(env).map(([envKey, envValue]) => ({
        key: envKey,
        value: String(envValue),
      })),
      dir: typeof dir === "string" ? dir : "",
    });
  }

  if (candidates.length === 0) {
    return {
      error:
        "No local stdio server was found. Remote URLs, containers, and other server types need their own fields.",
    };
  }
  return { candidates, skipped };
}
