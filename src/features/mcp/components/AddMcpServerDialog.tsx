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
import { riskCopy } from "../labels";
import { MCP_AUTHORIZATION_TIMEOUT_MS } from "../timeouts";

interface EnvRow {
  id: number;
  key: string;
  value: string;
}

type FormError = { message: string; kind: "validation" | "failure" };

const KINDS: { kind: McpServerKind; label: string; description: string }[] = [
  {
    kind: "remote",
    label: "Web server",
    description: "A server on the internet.",
  },
  {
    kind: "manifest",
    label: "Docker package",
    description: "A package Docker downloads.",
  },
  {
    kind: "command",
    label: "Local app",
    description: "A program on this computer.",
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
    return "Enter a complete URL starting with http:// or https://.";
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    return "The URL must start with http:// or https://.";
  }
  if (parsed.username || parsed.password) {
    return "The URL cannot include a username or password.";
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
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<FormError | null>(null);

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

  const validate = (): string | null => {
    const trimmedName = name.trim();
    if (!trimmedName) return "Enter a name.";
    if (trimmedName.length > 125) return "Use at most 125 characters.";
    if (trimmedName.toLowerCase() === "none") {
      return "“none” is reserved. Choose another name.";
    }
    if (!NAME_PATTERN.test(trimmedName)) {
      return "Start with a letter or number. Use letters, numbers, dots, underscores, or hyphens.";
    }
    if (kind === "remote" || kind === "manifest") {
      const problem = urlError(url.trim(), kind === "remote" ? "server" : "package");
      if (problem) return problem;
    }
    if (kind === "command") {
      if (!command.trim()) return "Enter the program to run.";
      const seen = new Set<string>();
      for (const row of envRows) {
        const key = row.key.trim();
        if (!key) {
          if (row.value) return "Each value needs a variable name.";
          continue;
        }
        if (!ENV_KEY_PATTERN.test(key)) {
          return `“${key}” isn’t a valid variable name. Use letters, numbers, and underscores.`;
        }
        const normalized = key.toUpperCase();
        if (seen.has(normalized)) {
          return `The variable “${key}” is listed twice.`;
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
      setError({ kind: "validation", message: problem });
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
          ? `Sign-in for ${trimmedName} didn’t finish. Finish it in your browser, then try again.`
          : `Adding ${trimmedName} didn’t finish. Try again.`,
        () => addMcpServer(input),
      );
      if (!mounted.current) return;
      closed.current = true;
      onAdded(trimmedName);
      dialog.current?.close();
    } catch (failure) {
      if (!mounted.current) return;
      setError({ kind: "failure", message: actionErrorMessage(failure) });
      actionLock.current = false;
      setBusy(false);
    }
  };

  return (
    <dialog
      ref={dialog}
      className="appdialog"
      aria-labelledby={`${id}-add-title`}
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
          <h2 id={`${id}-add-title`}>Add server</h2>
          <button
            type="button"
            className="iconbtn"
            aria-label="Close add server dialog"
            disabled={busy}
            onClick={close}
          >
            <Icon name="close" size={20} />
          </button>
        </div>
        {error?.kind === "failure" && (
          <ErrorBanner title="Couldn’t add this server.">
            <p>{error.message}</p>
          </ErrorBanner>
        )}
        {error?.kind === "validation" && (
          <p className="inline-error" role="alert">
            {error.message}
          </p>
        )}
        <fieldset className="catalog-unframed" disabled={busy}>
          <legend className="sr-only">Server details</legend>
          <fieldset className="catalog-unframed">
            <legend className="legend mcp-kinds-legend">Type</legend>
            <div className="options three">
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
            <p className="help mcp-risk">{riskCopy(kind)}</p>
          </fieldset>
          <label className="field" htmlFor={`${id}-name`}>
            Name
            <input
              id={`${id}-name`}
              required
              autoFocus
              maxLength={128}
              value={name}
              placeholder="my-server"
              onChange={(event) => setName(event.target.value)}
            />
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
              </label>
              <details className="mcp-advanced">
                <summary>Advanced</summary>
                <label className="check" htmlFor={`${id}-skip-auth`}>
                  <input
                    id={`${id}-skip-auth`}
                    type="checkbox"
                    checked={skipAuth}
                    onChange={(event) => setSkipAuth(event.target.checked)}
                  />
                  Connect without signing in
                </label>
                <p className="help">Only if the server allows guests.</p>
                <label className="field" htmlFor={`${id}-client-id`}>
                  Client ID (optional)
                  <input
                    id={`${id}-client-id`}
                    value={skipAuth ? "" : clientId}
                    placeholder="Usually leave blank"
                    disabled={skipAuth}
                    onChange={(event) => setClientId(event.target.value)}
                  />
                </label>
              </details>
            </>
          )}
          {kind === "manifest" && (
            <label className="field" htmlFor={`${id}-manifest-url`}>
              Package URL
              <input
                id={`${id}-manifest-url`}
                type="url"
                value={url}
                placeholder="https://example.com/mcp-manifest.json"
                onChange={(event) => setUrl(event.target.value)}
              />
              <span className="help">Docker must be running.</span>
            </label>
          )}
          {kind === "command" && (
            <>
              <label className="field" htmlFor={`${id}-command`}>
                Program
                <input
                  id={`${id}-command`}
                  value={command}
                  placeholder="npx"
                  onChange={(event) => setCommand(event.target.value)}
                />
              </label>
              <label className="field" htmlFor={`${id}-args`}>
                Arguments (one per line)
                <textarea
                  id={`${id}-args`}
                  rows={4}
                  value={args}
                  placeholder={"--port\n8080"}
                  onChange={(event) => setArgs(event.target.value)}
                />
              </label>
              <label className="field" htmlFor={`${id}-dir`}>
                Folder (optional)
                <input
                  id={`${id}-dir`}
                  value={dir}
                  placeholder="/Users/you/my-server"
                  onChange={(event) => setDir(event.target.value)}
                />
              </label>
              <fieldset className="fieldset">
                <legend className="legend">Variables (optional)</legend>
                <p className="help mcp-envhelp">Values are hidden after saving.</p>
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
                        placeholder="Value"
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
