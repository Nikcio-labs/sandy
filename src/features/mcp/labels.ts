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

/** The CLI's transport identifiers are terse; title-casing keeps them readable. */
export function transportLabel(transport: string): string {
  const parts = words(transport);
  if (!parts.length) return "Unknown transport";
  return parts
    .map((part) => ACRONYMS[part.toLowerCase()] ?? part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

/**
 * Status strings come from the CLI and may be renamed by its releases, so the
 * page presents them as reported instead of mapping them to a fixed list.
 */
export function statusLabel(status: string): string {
  if (status === "needs-auth") return "Authorization required";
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
 * values fall back to a local process, because offering a browser OAuth flow
 * for a server that does not speak HTTP would be misleading.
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
      return "Remote HTTP";
    case "manifest":
      return "Local manifest";
    case "command":
      return "Local command";
  }
}

/** The list row's type plus its transport when that adds information. */
export function serverMeta(server: McpServer): string {
  const kind = kindLabel(serverKind(server));
  const transport = transportLabel(server.transport);
  return kind.toLowerCase().includes(transport.toLowerCase()) ? kind : `${kind} · ${transport}`;
}

/** Trust and cleanup language shared by the detail pane and add dialog. */
export function trustCopy(kind: McpServerKind): { trust: string; cleanup: string } {
  switch (kind) {
    case "remote":
      return {
        trust:
          "Remote servers use the access their endpoint or OAuth account grants, not the sandbox's permissions. Dynamic gateways can discover registered servers themselves, so registering one can make it available before you load it. Only authorize and load endpoints you trust.",
        cleanup:
          "Unloading detaches it from that sandbox. Removing deletes the saved configuration and any OAuth token the CLI keeps for it, but it does not disconnect sandboxes already using the server.",
      };
    case "manifest":
      return {
        trust:
          "The CLI fetches the manifest URL and runs the OCI-packaged server on this computer through Docker, outside sandbox isolation. Dynamic gateways can discover registered servers themselves, so registration can make one available before you load it. Only add a manifest from a publisher you trust.",
        cleanup:
          "Unloading detaches it from that sandbox. Removing deletes the saved manifest reference on this computer, but it does not disconnect sandboxes already using the server.",
      };
    case "command":
      return {
        trust:
          "The executable runs on this computer with your account's permissions and receives its saved environment values. Only run code you trust.",
        cleanup:
          "Unloading detaches it from that sandbox. Removing deletes the saved command, its stored environment values, arguments, and working directory reference from this computer, but it does not disconnect sandboxes already using the server.",
      };
  }
}
