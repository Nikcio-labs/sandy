import { useEffect, useId, useRef, useState } from "react";
import type { FormEvent } from "react";
import type { McpInput, McpServer, McpServerKind } from "../../../domain/mcp";
import { addMcpServer } from "../../../domain/mcp";
import Icon from "../../../common/components/Icon";
import { ErrorBanner } from "../../../common/components/ErrorBanner";
import { useMountedRef } from "../../../common/hooks/useMountedRef";
import {
  ACTION_TIMEOUT_MS,
  actionErrorMessage,
  withActionTimeout,
} from "../../../common/lib/actionTimeout";
import { kindLabel } from "../labels";
import { logo, suggestedName, type Setup } from "../catalog";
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
    description: "HTTP endpoint",
  },
  {
    kind: "manifest",
    label: "Docker package",
    description: "Manifest URL",
  },
  {
    kind: "command",
    label: "Local app",
    description: "Stdio command",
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

export function AddMcpServerDialog({
  setup,
  servers,
  onBack,
  onAdded,
  onClose,
}: {
  setup: Setup;
  servers: McpServer[];
  onBack?: () => void;
  onAdded: (name: string) => void;
  onClose: () => void;
}) {
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const mounted = useMountedRef();
  const actionLock = useRef(false);
  const closed = useRef(false);
  const nextEnvId = useRef(1);
  const preset = setup === "custom" ? null : setup;
  const local = preset?.kind === "command" ? preset : null;
  const [kind, setKind] = useState<McpServerKind>(preset?.kind ?? "remote");
  const [name, setName] = useState(() => suggestedName(setup, servers));
  const [remoteUrl, setRemoteUrl] = useState(preset?.kind === "remote" ? preset.url : "");
  const [manifestUrl, setManifestUrl] = useState(preset?.kind === "manifest" ? preset.url : "");
  const url = kind === "remote" ? remoteUrl : manifestUrl;
  const [command, setCommand] = useState(local?.command ?? "npx");
  const [organization, setOrganization] = useState("");
  const [secret, setSecret] = useState("");
  const presetArgs = local
    ? [...local.args, ...(local.organization ? [organization.trim()] : [])]
    : [];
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

  useEffect(() => {
    if (error) dialog.current?.scrollTo({ top: 0 });
  }, [error]);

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
    if (servers.some((server) => server.name === trimmedName)) {
      return "That name is already saved. Choose a different name.";
    }
    if (kind === "remote" || kind === "manifest") {
      const problem = urlError(url.trim(), kind === "remote" ? "server" : "package");
      if (problem) return problem;
    }
    if (kind === "command") {
      if (!command.trim()) return "Enter the program to run.";
      if (
        local?.organization &&
        !/^[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,48}[a-zA-Z0-9])?$/.test(organization.trim())
      ) {
        return "Enter only your Azure DevOps organization name, such as contoso.";
      }
      if (local?.secret && !secret.trim()) return `Enter the ${local.secret.label.toLowerCase()}.`;
      if (local?.id === "mongodb" && !/^mongodb(?:\+srv)?:\/\/\S+/.test(secret.trim())) {
        return "Use a connection string starting with mongodb:// or mongodb+srv://.";
      }
      if (!local && ["npx", "node", "docker", "uvx"].includes(command.trim()) && !args.trim()) {
        return `Enter the arguments for ${command.trim()}, one per line.`;
      }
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
    event.stopPropagation();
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
      args: local
        ? presetArgs
        : kind === "command"
          ? args
              .split(/\r?\n/)
              .map((arg) => arg.trim())
              .filter(Boolean)
          : [],
      dir: kind === "command" ? dir.trim() : "",
      env: local?.secret
        ? [{ key: local.secret.key, value: secret.trim() }]
        : kind === "command"
          ? envRows
              .filter((row) => row.key.trim())
              .map((row) => ({ key: row.key.trim(), value: row.value }))
          : [],
      skipAuth: kind === "remote" ? skipAuth : false,
      clientId: kind === "remote" ? clientId.trim() : "",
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
      className="appdialog mcp-setup"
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
      <form
        onSubmit={(event) => void submit(event)}
        onChange={() => setError(null)}
        aria-busy={busy}
        noValidate
      >
        <div className="sectionhead">
          <h2 className="mcp-setup-title" id={`${id}-add-title`}>
            {preset && <img src={logo(preset.id)} width={28} height={28} alt="" />}
            {preset ? `Add ${preset.title}` : "Custom server"}
          </h2>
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
          {preset ? (
            <p className="help intro">
              {kindLabel(kind)} · {preset.description}
            </p>
          ) : (
            <fieldset className="catalog-unframed">
              <legend className="legend mcp-kinds-legend">What did the provider give you?</legend>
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
            </fieldset>
          )}
          <p className="help mcp-risk">
            {kind === "remote"
              ? "Use the provider’s MCP endpoint. If sign-in is required, Docker opens your browser."
              : kind === "manifest"
                ? "Docker must be running. The container runs on this computer, outside the sandbox."
                : "This program runs outside the sandbox with your access to this computer."}
          </p>
          <label className="field" htmlFor={`${id}-name`}>
            Name
            <input
              id={`${id}-name`}
              required
              autoFocus
              maxLength={125}
              value={name}
              placeholder="my-server"
              aria-describedby={`${id}-name-hint`}
              onChange={(event) => setName(event.target.value)}
            />
          </label>
          <p className="help mcp-name-hint" id={`${id}-name-hint`}>
            {onBack
              ? "Saved on this computer. Only the name goes in the template."
              : "Use this name in sandboxes and templates on this computer."}
          </p>
          {kind === "remote" && (
            <>
              <label className="field" htmlFor={`${id}-remote-url`}>
                Server URL
                <input
                  id={`${id}-remote-url`}
                  type="url"
                  value={url}
                  placeholder="https://mcp.example.com/mcp"
                  onChange={(event) => setRemoteUrl(event.target.value)}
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
                  Sign in later
                </label>
                <p className="help">Save now and authorize from Saved when you’re ready.</p>
                <label className="field" htmlFor={`${id}-client-id`}>
                  Client ID (optional)
                  <input
                    id={`${id}-client-id`}
                    value={clientId}
                    placeholder="Only for a pre-registered OAuth app"
                    onChange={(event) => setClientId(event.target.value)}
                  />
                </label>
              </details>
            </>
          )}
          {kind === "manifest" && (
            <>
              <label className="field" htmlFor={`${id}-manifest-url`}>
                Package URL
                <input
                  id={`${id}-manifest-url`}
                  aria-describedby={`${id}-manifest-help`}
                  type="url"
                  value={url}
                  placeholder="https://example.com/mcp-manifest.json"
                  onChange={(event) => setManifestUrl(event.target.value)}
                />
              </label>
              <p className="help mcp-name-hint" id={`${id}-manifest-help`}>
                Use a registry entry or a server.json or server.yaml URL for an OCI stdio package.
                For an image name, choose Local app and use docker.
              </p>
            </>
          )}
          {local && (
            <>
              <p className="help">{local.instructions}</p>
              {local.organization && (
                <label className="field">
                  Organization
                  <input
                    value={organization}
                    onChange={(event) => setOrganization(event.target.value)}
                    placeholder="contoso"
                  />
                  <span className="help">For dev.azure.com/contoso, enter contoso.</span>
                </label>
              )}
              {local.secret && (
                <label className="field">
                  {local.secret.label}
                  <input
                    type="password"
                    autoComplete="new-password"
                    value={secret}
                    onChange={(event) => setSecret(event.target.value)}
                  />
                  <span className="help">
                    Stored in your operating system’s credential manager.
                  </span>
                </label>
              )}
              <code className="mcp-command">{[command, ...presetArgs].join(" ")}</code>
            </>
          )}
          {kind === "command" && !local && (
            <>
              <label className="field" htmlFor={`${id}-command`}>
                Program
                <input
                  id={`${id}-command`}
                  value={command}
                  placeholder="npx"
                  onChange={(event) => setCommand(event.target.value)}
                />
                <span className="help">
                  Just the executable or its path, such as npx, uvx or docker.
                </span>
              </label>
              <label className="field" htmlFor={`${id}-args`}>
                Arguments (one per line)
                <textarea
                  id={`${id}-args`}
                  rows={4}
                  value={args}
                  placeholder={
                    command.trim() === "docker"
                      ? "run\n-i\n--rm\nyour/image"
                      : "-y\n@playwright/mcp@latest"
                  }
                  onChange={(event) => setArgs(event.target.value)}
                />
                <span className="help">
                  Put each flag and value on its own line. Keep secrets in Variables below.
                </span>
              </label>
              <label className="field" htmlFor={`${id}-dir`}>
                Folder (optional)
                <input
                  id={`${id}-dir`}
                  value={dir}
                  placeholder="Absolute path to the working folder"
                  onChange={(event) => setDir(event.target.value)}
                />
              </label>
              <fieldset className="fieldset">
                <legend className="legend">Variables (optional)</legend>
                <p className="help mcp-envhelp">
                  Use the variable name from the provider, such as API_KEY. Values are kept in your
                  system credential manager.
                </p>
                {envRows.map((row, index) => (
                  <div className="mcp-envrow" key={row.id}>
                    <label className="field">
                      <span className="sr-only">Environment variable name, row {index + 1}</span>
                      <input
                        value={row.key}
                        placeholder="VARIABLE_NAME"
                        autoComplete="off"
                        spellCheck={false}
                        onChange={(event) => updateEnvRow(row.id, { key: event.target.value })}
                      />
                    </label>
                    <label className="field">
                      <span className="sr-only">Environment variable value, row {index + 1}</span>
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
            {onBack && (
              <button type="button" className="textbtn" onClick={onBack} disabled={busy}>
                <Icon name="back" size={14} /> Catalog
              </button>
            )}
            <button type="button" className="btn" onClick={close} disabled={busy}>
              Cancel
            </button>
            <button type="submit" className="btn primary" disabled={busy}>
              {busy ? (
                <>
                  <span className="spinner" /> Adding…
                </>
              ) : onBack ? (
                "Add & select"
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
