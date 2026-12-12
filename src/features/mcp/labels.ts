import type { IconName } from "../../common/components/Icon";
import type { McpServer, McpServerKind } from "../../domain/mcp";

const ACRONYMS: Record<string, string> = {
  api: "API",
  http: "HTTP",
  https: "HTTPS",
  mcp: "MCP",
  oauth: "OAuth",
  sse: "SSE",
  stdio: "STDIO",
  url: "URL",
};

const words = (value: string) =>
  value
    .replace(/[_-]+/g, " ")
    .trim()
    .split(/\s+/)
    .filter(Boolean);

/**
 * Status strings come from the CLI and may be renamed by its releases, so the
 * page presents them as reported instead of mapping them to a fixed list.
 */
export function statusLabel(status: string): string {
  if (status === "needs-auth") return "Sign-in needed";
  const parts = words(status);
  if (!parts.length) return "Unknown";
  const sentence = parts
    .map((part) => ACRONYMS[part.toLowerCase()] ?? part.toLowerCase())
    .join(" ");
  return sentence.charAt(0).toUpperCase() + sentence.slice(1);
}

export type McpStatusTone = "ok" | "attention" | "error" | "neutral";

export function statusTone(status: string): McpStatusTone {
  const value = status.toLowerCase();
  if (/(error|fail|invalid|revoked|denied|expired)/.test(value)) return "error";
  if (/(unauthor|needs?|pending|required|missing|attention|not )/.test(value)) {
    return "attention";
  }
  if (/(authoriz|ready|connected|active|enabled|valid|loaded|running|ok)/.test(value)) {
    return "ok";
  }
  return "neutral";
}

/**
 * Transport names are the only kind signal the CLI list exposes. Unknown
 * values fall back to a local process, because offering a browser sign-in
 * flow for a server that does not speak HTTP would be misleading.
 */
export function serverKind(server: McpServer): McpServerKind {
  const transport = server.transport.toLowerCase();
  if (/manifest/.test(transport)) return "manifest";
  if (/(remote|http|https|sse|oauth)/.test(transport)) return "remote";
  if (/(command|stdio|exec|local|process)/.test(transport)) return "command";
  return /(oauth|authoriz)/.test(server.status.toLowerCase()) ? "remote" : "command";
}

export function serverSupportsAuthorization(server: McpServer): boolean {
  return (
    serverKind(server) === "remote" ||
    /(oauth|authoriz)/i.test(`${server.transport} ${server.status}`)
  );
}

export function serverIcon(server: McpServer): IconName {
  switch (serverKind(server)) {
    case "remote":
      return "globe";
    case "manifest":
      return "template";
    case "command":
      return "terminal";
  }
}

export function kindLabel(kind: McpServerKind): string {
  switch (kind) {
    case "remote":
      return "Web server";
    case "manifest":
      return "Docker package";
    case "command":
      return "Local app";
  }
}

/** The list and picker rows show the plain server type, not the CLI transport. */
export function serverMeta(server: McpServer): string {
  return kindLabel(serverKind(server));
}

/** The short consequence shown where a server is added or removed. */
export function riskCopy(kind: McpServerKind): string {
  switch (kind) {
    case "remote":
      return "Uses the server’s own account access.";
    case "manifest":
      return "Runs with Docker outside the sandbox.";
    case "command":
      return "Runs on this computer with your access.";
  }
}

/** What removal deletes; the remove dialog adds what survives. */
export function cleanupCopy(kind: McpServerKind): string {
  switch (kind) {
    case "remote":
      return "Deletes its saved setup and sign-in.";
    case "manifest":
      return "Deletes its saved setup.";
    case "command":
      return "Deletes its saved command, values, and folder.";
  }
}
