import { useEffect, useId, useRef, useState } from "react";
import type { FormEvent } from "react";
import type { McpInput, McpServerKind } from "../../../domain/mcp";
import { addMcpServer } from "../../../domain/mcp";
import Icon from "../../../common/components/Icon";
import { ErrorBanner } from "../../../common/components/ErrorBanner";
import { useMountedRef } from "../../../common/hooks/useMountedRef";
import {
  ACTION_TIMEOUT_MS,
  actionErrorMessage,
  withActionTimeout,
} from "../../../common/lib/actionTimeout";
import { trustCopy } from "../labels";
import { parseLocalMcpConfig, type LocalMcpConfig } from "../configImport";
import { MCP_AUTHORIZATION_TIMEOUT_MS } from "../timeouts";

interface EnvRow {
  id: number;
  key: string;
  value: string;
}

const KINDS: { kind: McpServerKind; label: string; description: string }[] = [
  {
    kind: "remote",
    label: "Remote HTTP URL",
    description: "A hosted endpoint. OAuth runs in your browser unless you skip it.",
  },
  {
    kind: "manifest",
    label: "Local manifest URL",
    description: "A manifest the CLI fetches to configure the server.",
  },
  {
    kind: "command",
    label: "Local executable",
    description: "A command Sandy runs on this computer.",
  },
];

const NAME_PATTERN = /^[a-zA-Z0-9][a-zA-Z0-9._-]*$/;
const ENV_KEY_PATTERN = /^[A-Za-z_][A-Za-z0-9_]*$/;

function urlError(value: string, subject: string): string | null {
  if (!value) return `Enter the ${subject} URL.`;
  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    return `Enter a complete ${subject} URL, starting with http:// or https://.`;
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    return `The ${subject} URL must start with http:// or https://.`;
  }
  if (parsed.username || parsed.password) {
    return `The ${subject} URL cannot include a username or password.`;
  }
  return null;
}

/**
 * Registers one MCP server with the CLI. Each transport has its own fields;
 * environment values are write-only, masked while typed, and never read
 * back after the dialog closes.
 */
export function AddMcpServerDialog({
  onAdded,
  onClose,
}: {
  onAdded: (name: string) => void;
  onClose: () => void;
}) {
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const mounted = useMountedRef();
  const actionLock = useRef(false);
  const closed = useRef(false);
  const nextEnvId = useRef(1);
  const [kind, setKind] = useState<McpServerKind>("remote");
  const [name, setName] = useState("");
  const [url, setUrl] = useState("");
  const [command, setCommand] = useState("");
  const [args, setArgs] = useState("");
  const [dir, setDir] = useState("");
  const [envRows, setEnvRows] = useState<EnvRow[]>([]);
  const [skipAuth, setSkipAuth] = useState(false);
  const [clientId, setClientId] = useState("");
  const [importOpen, setImportOpen] = useState(false);
  const [importText, setImportText] = useState("");
  const [importError, setImportError] = useState<string | null>(null);
  const [importCandidates, setImportCandidates] = useState<LocalMcpConfig[] | null>(null);
  const [importSkipped, setImportSkipped] = useState<string[]>([]);
  const [importChoice, setImportChoice] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!dialog.current?.open) dialog.current?.showModal();
  }, []);

  const close = () => {
    if (actionLock.current || closed.current) return;
    // Close through the parent immediately: a close event left pending while
    // the dialog exited could swallow a fast second open.
    closed.current = true;
    onClose();
    dialog.current?.close();
  };

  const addEnvRow = () => {
    const rowId = nextEnvId.current;
    nextEnvId.current += 1;
    setEnvRows((rows) => [...rows, { id: rowId, key: "", value: "" }]);
  };

  const updateEnvRow = (rowId: number, patch: Partial<Omit<EnvRow, "id">>) => {
    setEnvRows((rows) => rows.map((row) => (row.id === rowId ? { ...row, ...patch } : row)));
  };

  const removeEnvRow = (rowId: number) => {
    setEnvRows((rows) => rows.filter((row) => row.id !== rowId));
  };

  const applyLocalConfig = (config: LocalMcpConfig, index: number) => {
    setKind("command");
    setName(config.name);
    setCommand(config.command);
    setArgs(config.args.join("\n"));
    setDir(config.dir);
    setEnvRows(
      config.env.map((entry) => {
        const rowId = nextEnvId.current;
        nextEnvId.current += 1;
        return { id: rowId, ...entry };
      }),
    );
    setImportChoice(index);
    setError(null);
  };

  const importConfig = () => {
    const result = parseLocalMcpConfig(importText);
    if ("error" in result) {
      setImportError(result.error);
      return;
    }
    setImportError(null);
    setImportCandidates(result.candidates);
    setImportSkipped(result.skipped);
    applyLocalConfig(result.candidates[0], 0);
    // The pasted document can contain credentials; the masked rows below are
    // now the only copy shown after import.
    setImportText("");
  };

  const useAzureDevOpsExample = () => {
    applyLocalConfig(
      {
        name: "ado",
        command: "npx",
        args: [
          "-y",
          "@azure-devops/mcp",
          "your-organization",
          "--authentication",
          "azcli",
        ],
        env: [
          { key: "ado_mcp_project", value: "your-project" },
          { key: "ado_mcp_team", value: "your-team" },
        ],
        dir: "",
      },
      0,
    );
    setImportCandidates(null);
    setImportSkipped([]);
    setImportText("");
    setImportError(null);
    setImportOpen(false);
  };

  const validate = (): string | null => {
    const trimmedName = name.trim();
    if (!trimmedName) return "Enter a name for this MCP server.";
    if (trimmedName.length > 125) return "Use at most 125 characters for the server name.";
    if (trimmedName.toLowerCase() === "none") {
      return "“none” is reserved. Choose another name.";
    }
    if (!NAME_PATTERN.test(trimmedName)) {
      return "The name must start with a letter or number and use only letters, numbers, dots, underscores, or hyphens.";
    }
    if (kind === "remote" || kind === "manifest") {
      const problem = urlError(
        url.trim(),
        kind === "remote" ? "server" : "manifest",
      );
      if (problem) return problem;
    }
    if (kind === "command") {
      if (!command.trim()) return "Enter the executable to run.";
      const seen = new Set<string>();
      for (const row of envRows) {
        const key = row.key.trim();
        if (!key) {
          if (row.value) return "Each environment value needs a variable name.";
          continue;
        }
        if (!ENV_KEY_PATTERN.test(key)) {
          return `“${key}” is not a valid environment variable name. Use letters, numbers, and underscores, starting with a letter or underscore.`;
        }
        const normalized = key.toUpperCase();
        if (seen.has(normalized)) {
          return `The environment variable “${key}” is listed twice.`;
        }
        seen.add(normalized);
      }
    }
    return null;
  };

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (actionLock.current) return;
    const problem = validate();
    if (problem) {
      setError(problem);
      return;
    }
    actionLock.current = true;
    setBusy(true);
    setError(null);
    const trimmedName = name.trim();
    const input: McpInput = {
      name: trimmedName,
      kind,
      url: kind === "remote" || kind === "manifest" ? url.trim() : "",
      command: kind === "command" ? command.trim() : "",
      args:
        kind === "command"
          ? args
              .split(/\r?\n/)
              .map((arg) => arg.trim())
              .filter(Boolean)
          : [],
      dir: kind === "command" ? dir.trim() : "",
      env:
        kind === "command"
          ? envRows
              .filter((row) => row.key.trim())
              .map((row) => ({ key: row.key.trim(), value: row.value }))
          : [],
      skipAuth: kind === "remote" ? skipAuth : false,
      clientId: kind === "remote" && !skipAuth ? clientId.trim() : "",
    };
    try {
      await withActionTimeout(
        kind === "remote" ? MCP_AUTHORIZATION_TIMEOUT_MS : ACTION_TIMEOUT_MS,
        kind === "remote"
          ? `Adding ${trimmedName} did not finish. Complete any browser authorization, then try again.`
          : `Adding ${trimmedName} did not finish. The server CLI may be stuck; try again.`,
        () => addMcpServer(input),
      );
      if (!mounted.current) return;
      closed.current = true;
      onAdded(trimmedName);
      dialog.current?.close();
    } catch (failure) {
      if (!mounted.current) return;
      setError(actionErrorMessage(failure));
      actionLock.current = false;
      setBusy(false);
    }
  };

  const copy = trustCopy(kind);

  return (
    <dialog
      ref={dialog}
      className="appdialog mcp-add-dialog"
      aria-labelledby={`${id}-add-title`}
      aria-describedby={`${id}-add-description`}
      onCancel={(event) => {
        event.preventDefault();
        close();
      }}
      onClose={() => {
        if (closed.current) return;
        closed.current = true;
        onClose();
      }}
    >
      <form onSubmit={(event) => void submit(event)} aria-busy={busy} noValidate>
        <div className="sectionhead">
          <h2 id={`${id}-add-title`}>Add MCP server</h2>
          <button
            type="button"
            className="iconbtn"
            aria-label="Close add MCP server dialog"
            disabled={busy}
            onClick={close}
          >
            <Icon name="close" size={20} />
          </button>
        </div>
        <p className="help intro" id={`${id}-add-description`}>
          Register a server on this computer, then authorize and load it into a running sandbox.
        </p>
        {error && (
          <ErrorBanner title="Couldn’t add this MCP server.">
            <p>{error}</p>
          </ErrorBanner>
        )}
        <fieldset className="catalog-unframed" disabled={busy}>
          <legend className="sr-only">MCP server details</legend>
          <fieldset className="catalog-unframed">
            <legend className="legend mcp-kinds-legend">Server type</legend>
            <div className="mcp-kindoptions">
              {KINDS.map((option) => (
                <label
                  key={option.kind}
                  className={`option ${kind === option.kind ? "selected" : ""}`}
                >
                  <input
                    type="radio"
                    name={`${id}-kind`}
                    value={option.kind}
                    checked={kind === option.kind}
                    onChange={() => {
                      setKind(option.kind);
                      setError(null);
                    }}
                  />
                  <span className="option-body">
                    <span className="option-title">
                      <strong>{option.label}</strong>
                    </span>
                    <span className="help intro">{option.description}</span>
                  </span>
                </label>
              ))}
            </div>
          </fieldset>
          <label className="field" htmlFor={`${id}-name`}>
            Server name
            <input
              id={`${id}-name`}
              required
              autoFocus
              maxLength={128}
              value={name}
              placeholder="my-server"
              onChange={(event) => setName(event.target.value)}
            />
            <span className="help">
              A short name for this computer. Start with a letter or number; use letters, numbers,
              dots, underscores, or hyphens. “none” is reserved.
            </span>
          </label>
          {kind === "remote" && (
            <>
              <label className="field" htmlFor={`${id}-remote-url`}>
                Server URL
                <input
                  id={`${id}-remote-url`}
                  type="url"
                  value={url}
                  placeholder="https://mcp.example.com/mcp"
                  onChange={(event) => setUrl(event.target.value)}
                />
                <span className="help">
                  The hosted MCP endpoint. After adding it, open the server and choose Authorize to
                  sign in through your browser.
                </span>
              </label>
              <label className="check" htmlFor={`${id}-skip-auth`}>
                <input
                  id={`${id}-skip-auth`}
                  type="checkbox"
                  aria-describedby={`${id}-skip-help`}
                  checked={skipAuth}
                  onChange={(event) => setSkipAuth(event.target.checked)}
                />
                Skip OAuth and connect without authorization
              </label>
              <span className="help mcp-skiphelp" id={`${id}-skip-help`}>
                Use this only for a server that accepts anonymous requests. Without OAuth the
                server cannot verify your identity or grant you private tools.
              </span>
              <label className="field" htmlFor={`${id}-client-id`}>
                OAuth client ID (optional)
                <input
                  id={`${id}-client-id`}
                  value={skipAuth ? "" : clientId}
                  placeholder="Leave blank to use the server’s registration"
                  disabled={skipAuth}
                  onChange={(event) => setClientId(event.target.value)}
                />
                <span className="help">
                  Only needed when the server requires a specific client ID for its OAuth flow.
                </span>
              </label>
            </>
          )}
          {kind === "manifest" && (
            <label className="field" htmlFor={`${id}-manifest-url`}>
              Manifest URL
              <input
                id={`${id}-manifest-url`}
                type="url"
                value={url}
                placeholder="https://example.com/mcp-manifest.json"
                onChange={(event) => setUrl(event.target.value)}
              />
              <span className="help">
                The CLI fetches this manifest and runs the OCI-packaged server with Docker. Docker
                must be installed and running.
              </span>
            </label>
          )}
          {kind === "command" && (
            <>
              <div className="mcp-importbar">
                <button
                  type="button"
                  className="btn small"
                  aria-expanded={importOpen}
                  onClick={() => {
                    setImportOpen((open) => !open);
                    setImportError(null);
                  }}
                >
                  <Icon name="code" size={14} /> Import JSON configuration
                </button>
                <button type="button" className="btn small" onClick={useAzureDevOpsExample}>
                  Use Azure DevOps example
                </button>
              </div>
              {importOpen && (
                <section className="mcp-import" aria-labelledby={`${id}-import-title`}>
                  <h3 id={`${id}-import-title`}>Import a local MCP configuration</h3>
                  <p className="help">
                    Paste a <code>servers</code> or <code>mcpServers</code> JSON block using a
                    local command. Azure DevOps, for example, runs{" "}
                    <code>npx @azure-devops/mcp</code> with <code>azcli</code> authentication;
                    sign in with <code>az login</code> first and replace its organization, project,
                    and team placeholders.
                  </p>
                  <label className="field">
                    MCP configuration JSON
                    <textarea
                      rows={7}
                      value={importText}
                      spellCheck={false}
                      placeholder={`{\n  "servers": {\n    "ado": {\n      "type": "stdio",\n      "command": "npx",\n      "args": ["-y", "@azure-devops/mcp", "your-organization"],\n      "env": { "ado_mcp_project": "your-project" }\n    }\n  }\n}`}
                      onChange={(event) => {
                        setImportText(event.target.value);
                        setImportCandidates(null);
                        setImportSkipped([]);
                      }}
                    />
                  </label>
                  {importError && (
                    <p className="help mcp-importerror" role="alert">
                      {importError}
                    </p>
                  )}
                  {importCandidates && importCandidates.length > 1 && (
                    <label className="field">
                      Server in this configuration
                      <select
                        value={importChoice}
                        onChange={(event) => {
                          const index = Number(event.target.value);
                          const candidate = importCandidates[index];
                          if (candidate) applyLocalConfig(candidate, index);
                        }}
                      >
                        {importCandidates.map((candidate, index) => (
                          <option key={`${candidate.name}-${index}`} value={index}>
                            {candidate.name}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}
                  {importCandidates && (
                    <p className="help" role="status">
                      Loaded {importCandidates[importChoice]?.name ?? "configuration"}. Review the
                      fields below; pasted values were cleared.
                    </p>
                  )}
                  {importSkipped.length > 0 && (
                    <p className="help">
                      Skipped non-local server
                      {importSkipped.length === 1 ? "" : "s"}: {importSkipped.join(", ")}.
                    </p>
                  )}
                  <div className="actionbar">
                    <button
                      type="button"
                      className="btn"
                      onClick={() => {
                        setImportOpen(false);
                        setImportError(null);
                        setImportCandidates(null);
                        setImportSkipped([]);
                      }}
                    >
                      Close import
                    </button>
                    <button
                      type="button"
                      className="btn primary"
                      disabled={!importText.trim()}
                      onClick={importConfig}
                    >
                      Use configuration
                    </button>
                  </div>
                </section>
              )}
              <label className="field" htmlFor={`${id}-command`}>
                Executable
                <input
                  id={`${id}-command`}
                  value={command}
                  placeholder="npx"
                  onChange={(event) => setCommand(event.target.value)}
                />
                <span className="help">
                  A program on this computer, or a command already on your PATH. For example,
                  Node’s <code>npx</code> can start package-based servers. Azure CLI
                  authentication (<code>azcli</code>) needs <code>az login</code> on this computer
                  first.
                </span>
              </label>
              <label className="field" htmlFor={`${id}-args`}>
                Arguments (one per line)
                <textarea
                  id={`${id}-args`}
                  rows={4}
                  value={args}
                  placeholder={"-y\n@azure-devops/mcp\nyour-organization\n--authentication\nazcli"}
                  onChange={(event) => setArgs(event.target.value)}
                />
                <span className="help">
                  Each line becomes one argument. Spaces inside a line are kept as part of that
                  argument. Replace placeholders such as <code>your-organization</code>.
                </span>
              </label>
              <label className="field" htmlFor={`${id}-dir`}>
                Working directory (optional)
                <input
                  id={`${id}-dir`}
                  value={dir}
                  placeholder="/Users/you/projects/my-server"
                  onChange={(event) => setDir(event.target.value)}
                />
                <span className="help">
                  The folder the executable starts in. Leave blank to use the CLI’s working
                  directory.
                </span>
              </label>
              <fieldset className="fieldset">
                <legend className="legend">Environment variables (optional)</legend>
                <p className="help mcp-envhelp">
                  Values are masked here, stored in this computer’s credential store, and never
                  shown again by Sandy. Add only values this server needs, such as API tokens.
                  Names are passed unchanged; Azure DevOps uses <code>ado_mcp_project</code> and{" "}
                  <code>ado_mcp_team</code>.
                </p>
                {envRows.map((row, index) => (
                  <div className="mcp-envrow" key={row.id}>
                    <label className="field">
                      <span className="sr-only">
                        Environment variable name, row {index + 1}
                      </span>
                      <input
                        value={row.key}
                        placeholder="VARIABLE_NAME"
                        autoComplete="off"
                        spellCheck={false}
                        onChange={(event) => updateEnvRow(row.id, { key: event.target.value })}
                      />
                    </label>
                    <label className="field">
                      <span className="sr-only">
                        Environment variable value, row {index + 1}
                      </span>
                      <input
                        type="password"
                        autoComplete="new-password"
                        value={row.value}
                        placeholder="Write-only value"
                        onChange={(event) => updateEnvRow(row.id, { value: event.target.value })}
                      />
                    </label>
                    <button
                      type="button"
                      className="iconbtn mcp-envremove"
                      aria-label={`Remove environment variable ${row.key.trim() || `row ${index + 1}`}`}
                      onClick={() => removeEnvRow(row.id)}
                    >
                      <Icon name="trash" size={16} />
                    </button>
                  </div>
                ))}
                <button type="button" className="btn small" onClick={addEnvRow}>
                  <Icon name="plus" size={14} /> Add variable
                </button>
              </fieldset>
            </>
          )}
          <div className="banner mcp-trust">
            <strong>Trust and cleanup</strong>
            <p>{copy.trust}</p>
            <p>{copy.cleanup}</p>
          </div>
          <div className="actionbar end">
            <button type="button" className="btn" onClick={close} disabled={busy}>
              Cancel
            </button>
            <button type="submit" className="btn primary" disabled={busy}>
              {busy ? (
                <>
                  <span className="spinner" /> Adding…
                </>
              ) : (
                "Add server"
              )}
            </button>
          </div>
        </fieldset>
      </form>
    </dialog>
  );
}
