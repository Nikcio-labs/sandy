import { describe, expect, it } from "vite-plus/test";
import { parseLocalMcpConfig } from "../features/mcp/configImport";

describe("local MCP configuration import", () => {
  it("maps the Azure DevOps stdio example", () => {
    const result = parseLocalMcpConfig(
      JSON.stringify({
        servers: {
          ado: {
            type: "stdio",
            command: "npx",
            args: ["-y", "@azure-devops/mcp", "{organization}", "--authentication", "azcli"],
            env: { ado_mcp_project: "Contoso", ado_mcp_team: "Fabrikam Team" },
          },
        },
      }),
    );
    expect(result).toEqual({
      candidates: [
        {
          name: "ado",
          command: "npx",
          args: ["-y", "@azure-devops/mcp", "{organization}", "--authentication", "azcli"],
          env: [
            { key: "ado_mcp_project", value: "Contoso" },
            { key: "ado_mcp_team", value: "Fabrikam Team" },
          ],
          dir: "",
        },
      ],
      skipped: [],
    });
  });

  it("accepts mcpServers, cwd, scalar arguments, and skips remote entries", () => {
    const result = parseLocalMcpConfig(
      JSON.stringify({
        mcpServers: {
          files: {
            command: "node",
            args: ["server.js", 7, false],
            cwd: "/srv/files",
            env: { PORT: 8080 },
          },
          hosted: { type: "http", url: "https://example.com/mcp" },
        },
      }),
    );
    expect(result).toEqual({
      candidates: [
        {
          name: "files",
          command: "node",
          args: ["server.js", "7", "false"],
          env: [{ key: "PORT", value: "8080" }],
          dir: "/srv/files",
        },
      ],
      skipped: ["hosted"],
    });
  });

  it("accepts a single server object with a name", () => {
    expect(parseLocalMcpConfig('{"name":"local","command":"server"}')).toEqual({
      candidates: [{ name: "local", command: "server", args: [], env: [], dir: "" }],
      skipped: [],
    });
  });

  it("rejects missing or malformed local details without leaking values", () => {
    expect(parseLocalMcpConfig("")).toEqual({ error: "Paste an MCP server configuration first." });
    const invalid = [
      "not json",
      "[]",
      '{"servers":{}}',
      '{"servers":{"x":{"type":"http","url":"https://x"}}}',
    ];
    for (const text of invalid) {
      const result = parseLocalMcpConfig(text);
      expect("error" in result).toBe(true);
    }
    expect(
      parseLocalMcpConfig('{"servers":{"x":{"command":"server","args":[null]}}}'),
    ).toEqual({ error: "“x” has arguments or environment values that are not text or numbers." });
  });
});
