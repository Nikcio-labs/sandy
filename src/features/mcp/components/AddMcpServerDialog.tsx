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
import {
  EndpointSettings,
  LocalSettings,
  providerVariables,
  tokenHeader,
  type Settings,
} from "./ProviderSettings";
import { RemoteSettings, initialRemote, remoteError, remoteSettings } from "./RemoteSettings";
import { SecretRows, type SecretRow } from "./SecretRows";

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
  const [settings, setSettings] = useState<Settings>({});
  const [args, setArgs] = useState(local?.args.join("\n") ?? "");
  const [dir, setDir] = useState("");
  const [envRows, setEnvRows] = useState<SecretRow[]>([]);
  const [remote, setRemote] = useState(initialRemote);
  const [apiToken, setApiToken] = useState("");
  const authorization = tokenHeader(preset?.id ?? "", apiToken);
  const webSettings = authorization
    ? { ...remote, headers: [...remote.headers, { ...authorization, id: -1 }] }
    : remote;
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

  const commandArgs = args
    .split(/\r?\n/)
    .map((arg) => arg.trim())
    .filter(Boolean);
  const env = providerVariables(local?.id ?? "", settings);
  const githubOAuth = local?.id === "github" && settings.githubOAuth === "true";
  const callbackPort = settings.GITHUB_OAUTH_CALLBACK_PORT?.trim();
  if (local?.secret && !githubOAuth && secret.trim())
    env.push({ key: local.secret.key, value: secret.trim() });
  const domains = settings.domains?.split(/[,\s]+/).filter(Boolean) ?? [];
  if (local?.organization) {
    const position = commandArgs.indexOf("{organization}");
    if (position >= 0) commandArgs[position] = organization.trim() || "{organization}";
    if (settings.auth) commandArgs.push("--authentication", settings.auth);
    if (domains.length) commandArgs.push("-d", ...new Set(["core", ...domains]));
    if (settings.auth === "envvar")
      env.push({ key: "ADO_MCP_AUTH_TOKEN", value: settings.token?.trim() ?? "" });
    if (settings.auth === "pat") {
      const bytes = new TextEncoder().encode(`${settings.email?.trim()}:${settings.token?.trim()}`);
      env.push({
        key: "PERSONAL_ACCESS_TOKEN",
        value: btoa(Array.from(bytes, (byte) => String.fromCharCode(byte)).join("")),
      });
    }
  }
  if (local?.id === "mongodb" && settings.readOnly !== "false") commandArgs.push("--readOnly");
  env.push(
    ...envRows
      .filter((row) => row.key.trim() || row.value)
      .map(({ key, value }) => ({ key: key.trim(), value })),
  );
  if (local?.id === "github" && commandArgs[0] === "run") {
    if (githubOAuth && callbackPort)
      commandArgs.splice(1, 0, "-p", `127.0.0.1:${callbackPort}:${callbackPort}`);
    // Docker needs explicit forwarding by name. The values stay in the launcher.
    commandArgs.splice(
      1,
      0,
      ...env.filter(({ key }) => ENV_KEY_PATTERN.test(key)).flatMap(({ key }) => ["-e", key]),
    );
  }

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
      if (kind === "remote") return remoteError(webSettings);
    }
    if (kind === "command") {
      if (!command.trim()) return "Enter the program to run.";
      if (
        local?.organization &&
        !/^[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,48}[a-zA-Z0-9])?$/.test(organization.trim())
      ) {
        return "Enter only your Azure DevOps organization name, such as contoso.";
      }
      if (
        local?.organization &&
        args.split(/\r?\n/).filter((arg) => arg.trim() === "{organization}").length !== 1
      )
        return "Include {organization} exactly once on its own line in Arguments.";
      if (domains.some((domain) => !/^[a-z][a-z-]*$/.test(domain)))
        return "Use comma-separated domain names.";
      if (settings.auth === "pat" && !settings.email?.trim())
        return "Enter your Azure DevOps email.";
      if (["pat", "envvar"].includes(settings.auth) && !settings.token?.trim())
        return "Enter your Azure DevOps token.";
      if (githubOAuth) {
        if (!/^[1-9]\d{0,4}$/.test(callbackPort) || Number(callbackPort) > 65535)
          return "Use a GitHub callback port from 1 to 65535.";
        if (settings.GITHUB_OAUTH_CLIENT_SECRET?.trim() && !settings.GITHUB_OAUTH_CLIENT_ID?.trim())
          return "Enter the GitHub OAuth client ID for this client secret.";
      }
      if (settings.PLAYWRIGHT_MCP_MOBILE && settings.PLAYWRIGHT_MCP_DEVICE?.trim())
        return "Choose either a specific emulated device or a generic mobile device.";
      if (settings.BRAVE_API_KEY_FILE?.trim() && secret.trim())
        return "Use either the Brave Search API key or a key file.";
      if (settings.MDB_MCP_CONNECTION_STRINGS?.trim()) {
        let connections: unknown;
        try {
          connections = JSON.parse(settings.MDB_MCP_CONNECTION_STRINGS);
        } catch {
          return "Enter named connections as a JSON object.";
        }
        if (
          !connections ||
          typeof connections !== "object" ||
          Array.isArray(connections) ||
          !Object.keys(connections).length ||
          Object.values(connections).some(
            (value) => typeof value !== "string" || !/^mongodb(?:\+srv)?:\/\/\S+$/.test(value),
          )
        )
          return "Use a JSON object with a MongoDB connection string for each name.";
      }
      if (
        Boolean(settings.MDB_MCP_API_CLIENT_ID?.trim()) !==
        Boolean(settings.MDB_MCP_API_CLIENT_SECRET?.trim())
      )
        return "Provide both Atlas client ID and secret.";
      const alternateAuth =
        githubOAuth ||
        settings.BRAVE_API_KEY_FILE?.trim() ||
        settings.FIRECRAWL_API_URL?.trim() ||
        settings.FIRECRAWL_OAUTH_TOKEN?.trim() ||
        settings.MDB_MCP_API_CLIENT_ID?.trim() ||
        settings.MDB_MCP_CONNECTION_STRINGS?.trim() ||
        settings.MDB_MCP_CONFIG?.trim();
      if (local?.secret && !secret.trim() && !alternateAuth)
        return `Enter the ${local.secret.label.toLowerCase()}.`;
      if (
        local?.id === "mongodb" &&
        secret.trim() &&
        !/^mongodb(?:\+srv)?:\/\/\S+$/.test(secret.trim())
      ) {
        return "Use a connection string starting with mongodb:// or mongodb+srv://.";
      }
      if (["npx", "node", "docker", "uvx"].includes(command.trim()) && !args.trim()) {
        return `Enter the arguments for ${command.trim()}, one per line.`;
      }
      const seen = new Set<string>();
      for (const row of env) {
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
      args: kind === "command" ? commandArgs : [],
      dir: kind === "command" ? dir.trim() : "",
      env: kind === "command" ? env : [],
      skipAuth: kind === "remote" && remote.skipAuth,
      clientId: kind === "remote" ? remote.clientId.trim() : "",
      ...(kind === "remote" && { remote: remoteSettings(webSettings) }),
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
                  aria-describedby={`${id}-endpoint-help`}
                />
              </label>
              <p className="help mcp-name-hint" id={`${id}-endpoint-help`}>
                Include any provider-specific path and query settings here. Use headers for secrets.
              </p>
              {preset && (
                <EndpointSettings
                  id={preset.id}
                  title={preset.title}
                  url={remoteUrl}
                  onChange={setRemoteUrl}
                  token={apiToken}
                  onToken={setApiToken}
                />
              )}
              <RemoteSettings value={remote} onChange={setRemote} />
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
              {local.secret && !githubOAuth && (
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
              <LocalSettings
                id={local.id}
                title={local.title}
                values={settings}
                onChange={setSettings}
              />
              <code className="mcp-command">{[command, ...commandArgs].join(" ")}</code>
            </>
          )}
          {kind === "command" && (
            <details className="mcp-advanced" open={!local}>
              <summary>{local ? "Advanced" : "Launch settings"}</summary>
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
                  {local?.organization && " Keep {organization} where the organization belongs."}
                  {local?.id === "github" &&
                    " Docker run forwards the variables below by name automatically."}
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
              <SecretRows rows={envRows} onChange={setEnvRows} />
            </details>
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
