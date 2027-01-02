import { useEffect, useId, useMemo, useRef, useState } from "react";
import type { FormEvent } from "react";
import { Banner } from "../../../common/components/Banner";
import { Button } from "../../../common/components/Button";
import {
  Dialog,
  DialogClose,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "../../../common/components/Dialog";
import { Spinner } from "../../../common/components/Progress";
import type { McpInput, McpServer, McpServerKind } from "../../../domain/mcp";
import { addMcpServer } from "../../../domain/mcp";
import Icon from "../../../common/components/Icon";
import { ErrorBanner } from "../../../common/components/ErrorBanner";
import { OptionCard } from "../../../common/components/OptionCard";
import { SecretField } from "../../../common/components/SecretInput";
import { TextAreaField } from "../../../common/components/TextAreaField";
import { TextField } from "../../../common/components/TextField";
import { useMountedRef } from "../../../common/hooks/useMountedRef";
import {
  ACTION_TIMEOUT_MS,
  actionErrorMessage,
  withActionTimeout,
} from "../../../common/lib/actionTimeout";
import {
  absolutePathCheck,
  envVariableNameCheck,
  validateWith,
} from "../../../common/lib/validation";
import { kindLabel } from "../labels";
import { logo, suggestedName, type Setup } from "../catalog";
import {
  decodeAzurePat,
  encodeAzurePat,
  getRowValue,
  getTokenFromHeaders,
  removeRowKeys,
  secretRowValueValidation,
  setRowValue,
  setTokenInHeaders,
  type SecretRow,
} from "../envSync";
import { MCP_AUTHORIZATION_TIMEOUT_MS } from "../timeouts";
import {
  AZURE_AUTH_ENV_KEYS,
  EndpointSettings,
  GITHUB_OAUTH_ENV_KEYS,
  LocalSettings,
  nonSecretLocalKeys,
  presetLocalKeys,
  tokenPrefix,
  type LocalModeState,
} from "./ProviderSettings";
import { RemoteSettings, initialRemote, remoteError, remoteSettings } from "./RemoteSettings";
import { SecretRows } from "./SecretRows";
import { Disclosure } from "../../../common/components/Disclosure";
import { Fieldset, HelpText } from "../../../common/components/ActionBar";

type FormError = { message: string; kind: "validation" | "failure" };
type ValidationProblem = { message: string; focus?: () => void };

function focusField(element: HTMLElement | null) {
  if (!element) return;
  for (
    let details = element.closest("details");
    details;
    details = details.parentElement?.closest("details") ?? null
  ) {
    details.open = true;
  }
  element.focus();
}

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
const ORGANIZATION_PATTERN = /^[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,48}[a-zA-Z0-9])?$/;

function serverNameError(value: string, servers: McpServer[]): string | null {
  const trimmed = value.trim();
  if (!trimmed) return "Enter a name.";
  if (trimmed.length > 125) return "Use at most 125 characters.";
  if (trimmed.toLowerCase() === "none") {
    return "“none” is reserved. Choose another name.";
  }
  if (!NAME_PATTERN.test(trimmed)) {
    return "Start with a letter or number. Use letters, numbers, dots, underscores, or hyphens.";
  }
  if (servers.some((server) => server.name === trimmed)) {
    return "That name is already saved. Choose a different name.";
  }
  return null;
}

const INITIAL_LOCAL_MODE: LocalModeState = {
  auth: "",
  email: "",
  token: "",
  domains: "",
  githubOAuth: false,
  readOnly: true,
};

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
  const nameInput = useRef<HTMLInputElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const dirRef = useRef<HTMLInputElement>(null);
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
  const [mode, setMode] = useState<LocalModeState>(INITIAL_LOCAL_MODE);
  const [args, setArgs] = useState(local?.args.join("\n") ?? "");
  const [dir, setDir] = useState("");
  const [envRows, setEnvRows] = useState<SecretRow[]>([]);
  const [remote, setRemote] = useState(initialRemote);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<FormError | null>(null);

  const authPrefix = preset?.kind === "remote" ? tokenPrefix(preset.id) : null;
  const apiToken = authPrefix ? getTokenFromHeaders(remote.headers, authPrefix) : "";
  const nonSecretKeys = useMemo(() => (local ? nonSecretLocalKeys(local.id) : new Set<string>()), [
    local,
  ]);
  const managedKeys = useMemo(
    () => (local ? presetLocalKeys(local.id, local.secret?.key) : new Set<string>()),
    [local],
  );

  useEffect(() => {
    // showModal() moves focus to the first tabbable control (the Close button), not React's mount-time autoFocus target.
    nameInput.current?.focus();
  }, []);

  useEffect(() => {
    if (error) body.current?.scrollTo({ top: 0 });
  }, [error]);

  const close = () => {
    if (actionLock.current || closed.current) return;
    // Close through the parent immediately: a close event left pending while the dialog exited could swallow a fast second open.
    closed.current = true;
    onClose();
    dialog.current?.close();
  };

  const setEnv = (key: string, value: string) =>
    setEnvRows((rows) => setRowValue(rows, key, value));

  const handleEnvRowsChange = (nextRows: SecretRow[]) => {
    if (local?.id === "azure-devops" && mode.auth === "pat") {
      const previousPat = getRowValue(envRows, "PERSONAL_ACCESS_TOKEN");
      const nextPat = getRowValue(nextRows, "PERSONAL_ACCESS_TOKEN");
      if (nextPat !== previousPat) {
        if (!nextPat) {
          setMode((current) => ({ ...current, email: "", token: "" }));
        } else {
          const decoded = decodeAzurePat(nextPat);
          if (decoded) setMode((current) => ({ ...current, ...decoded }));
        }
      }
    }
    setEnvRows(nextRows);
  };

  const handleAuthChange = (auth: string) => {
    setMode((current) => ({ ...current, auth, email: "", token: "" }));
    setEnvRows((rows) => removeRowKeys(rows, AZURE_AUTH_ENV_KEYS));
  };

  const handlePatChange = (email: string, token: string) => {
    setMode((current) => ({ ...current, email, token }));
    const encoded = email.trim() || token.trim() ? encodeAzurePat(email, token) : "";
    setEnvRows((rows) => setRowValue(rows, "PERSONAL_ACCESS_TOKEN", encoded));
  };

  const handleGitHubOAuthChange = (enabled: boolean) => {
    setMode((current) => ({ ...current, githubOAuth: enabled }));
    setEnvRows((rows) => {
      if (enabled) {
        const withoutPat = removeRowKeys(rows, ["GITHUB_PERSONAL_ACCESS_TOKEN"]);
        return getRowValue(withoutPat, "GITHUB_OAUTH_CALLBACK_PORT")
          ? withoutPat
          : setRowValue(withoutPat, "GITHUB_OAUTH_CALLBACK_PORT", "8085");
      }
      return removeRowKeys(rows, GITHUB_OAUTH_ENV_KEYS);
    });
  };

  const handleApiTokenChange = (token: string) => {
    if (!authPrefix) return;
    setRemote((current) => ({
      ...current,
      headers: setTokenInHeaders(current.headers, authPrefix, token),
    }));
  };

  const envValue = (key: string) => getRowValue(envRows, key);
  const githubOAuth = local?.id === "github" && mode.githubOAuth;
  const secret = local?.secret && !githubOAuth ? envValue(local.secret.key) : "";
  const callbackPort = envValue("GITHUB_OAUTH_CALLBACK_PORT").trim();
  const domains = mode.domains.split(/[,\s]+/).filter(Boolean);

  const commandArgs = args
    .split(/\r?\n/)
    .map((arg) => arg.trim())
    .filter(Boolean);
  if (local?.organization) {
    const position = commandArgs.indexOf("{organization}");
    if (position >= 0) commandArgs[position] = organization.trim() || "{organization}";
    if (mode.auth) commandArgs.push("--authentication", mode.auth);
    if (domains.length) commandArgs.push("-d", ...new Set(["core", ...domains]));
  }
  if (local?.id === "mongodb" && mode.readOnly) commandArgs.push("--readOnly");

  const env = envRows
    .filter((row) => row.key.trim() || row.value)
    .map(({ key, value }) => {
      const trimmedKey = key.trim();
      return {
        key: trimmedKey,
        value: managedKeys.has(trimmedKey.toUpperCase()) ? value.trim() : value,
      };
    })
    .filter((row) => row.key || row.value);

  if (local?.id === "github" && commandArgs[0] === "run") {
    if (githubOAuth && callbackPort)
      commandArgs.splice(1, 0, "-p", `127.0.0.1:${callbackPort}:${callbackPort}`);
    // Docker needs explicit forwarding by name. The values stay in the launcher.
    const forwarded = [
      ...new Set(env.map(({ key }) => key).filter((key) => !envVariableNameCheck(key))),
    ];
    commandArgs.splice(1, 0, ...forwarded.flatMap((key) => ["-e", key]));
  }

  const focusEnvValue = (rowId: number) => {
    const input = dialog.current?.querySelector<HTMLInputElement>(
      `[data-secret-row="${rowId}"] .mcp-env-value input`,
    );
    focusField(input ?? null);
  };

  const validate = (): string | ValidationProblem | null => {
    const trimmedName = name.trim();
    const nameProblem = serverNameError(trimmedName, servers);
    if (nameProblem) return nameProblem;
    if (kind === "remote" || kind === "manifest") {
      const problem = urlError(url.trim(), kind === "remote" ? "server" : "package");
      if (problem) return problem;
      if (kind === "remote") return remoteError(remote);
    }
    if (kind === "command") {
      if (!command.trim()) return "Enter the program to run.";
      if (dir.trim()) {
        const folderProblem = absolutePathCheck(dir, "folder");
        if (folderProblem) {
          return { message: folderProblem, focus: () => focusField(dirRef.current) };
        }
      }
      if (local?.organization && !ORGANIZATION_PATTERN.test(organization.trim())) {
        return "Enter only your Azure DevOps organization name, such as contoso.";
      }
      if (
        local?.organization &&
        args.split(/\r?\n/).filter((arg) => arg.trim() === "{organization}").length !== 1
      )
        return "Include {organization} exactly once on its own line in Arguments.";
      if (domains.some((domain) => !/^[a-z][a-z-]*$/.test(domain)))
        return "Use comma-separated domain names.";
      if (mode.auth === "pat" && !mode.email.trim()) return "Enter your Azure DevOps email.";
      if (mode.auth === "pat" && !mode.token.trim()) return "Enter your Azure DevOps token.";
      if (mode.auth === "envvar" && !envValue("ADO_MCP_AUTH_TOKEN").trim())
        return "Enter your Azure DevOps token.";
      if (githubOAuth) {
        if (!/^[1-9]\d{0,4}$/.test(callbackPort) || Number(callbackPort) > 65535)
          return "Use a GitHub callback port from 1 to 65535.";
        if (
          envValue("GITHUB_OAUTH_CLIENT_SECRET").trim() &&
          !envValue("GITHUB_OAUTH_CLIENT_ID").trim()
        )
          return "Enter the GitHub OAuth client ID for this client secret.";
      }
      if (envValue("PLAYWRIGHT_MCP_MOBILE") && envValue("PLAYWRIGHT_MCP_DEVICE").trim())
        return "Choose either a specific emulated device or a generic mobile device.";
      if (envValue("BRAVE_API_KEY_FILE").trim() && secret.trim())
        return "Use either the Brave Search API key or a key file.";
      const connectionStrings = envValue("MDB_MCP_CONNECTION_STRINGS");
      if (connectionStrings.trim()) {
        let connections: unknown;
        try {
          connections = JSON.parse(connectionStrings);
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
        Boolean(envValue("MDB_MCP_API_CLIENT_ID").trim()) !==
        Boolean(envValue("MDB_MCP_API_CLIENT_SECRET").trim())
      )
        return "Provide both Atlas client ID and secret.";
      const alternateAuth =
        githubOAuth ||
        envValue("BRAVE_API_KEY_FILE").trim() ||
        envValue("FIRECRAWL_API_URL").trim() ||
        envValue("FIRECRAWL_OAUTH_TOKEN").trim() ||
        envValue("MDB_MCP_API_CLIENT_ID").trim() ||
        envValue("MDB_MCP_CONNECTION_STRINGS").trim() ||
        envValue("MDB_MCP_CONFIG").trim();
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
      for (const row of envRows) {
        const key = row.key.trim();
        if (!key) {
          if (row.value) return "Each value needs a variable name.";
          continue;
        }
        if (envVariableNameCheck(key)) {
          return `“${key}” isn’t a valid variable name. Use letters, numbers, and underscores.`;
        }
        const normalized = key.toUpperCase();
        if (seen.has(normalized)) {
          return `The variable “${key}” is listed twice.`;
        }
        seen.add(normalized);
        const valueProblem = secretRowValueValidation(row.key, row.value);
        if (valueProblem.state === "invalid") {
          return {
            message: valueProblem.message ?? "Enter a value, or remove this row.",
            focus: () => focusEnvValue(row.id),
          };
        }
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
      const message = typeof problem === "string" ? problem : problem.message;
      setError({ kind: "validation", message });
      if (typeof problem !== "string") problem.focus?.();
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
      ...(kind === "remote" && { remote: remoteSettings(remote) }),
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

  const nameField = (
    <TextField
      id={`${id}-name`}
      inputRef={nameInput}
      label="Name"
      required
      maxLength={125}
      value={name}
      placeholder="my-server"
      validate={validateWith((value) => serverNameError(value, servers))}
      showValidation={error?.kind === "validation"}
      onChange={(event) => setName(event.target.value)}
      help={
        onBack
          ? "Saved on this computer. Only the name goes in the template."
          : "Use this name in sandboxes and templates on this computer."
      }
    />
  );

  const variableCount = env.length;

  return (
    <Dialog
      ref={dialog}
      className="h-fit max-h-[calc(100dvh-40px)] w-[min(980px,calc(100vw-48px))] overflow-clip p-0 open:flex open:flex-col max-[600px]:max-h-[calc(100dvh-24px)] max-[600px]:w-[calc(100vw-24px)] [@media(max-height:660px)]:max-h-[calc(100dvh-24px)] [@media(max-height:660px)]:w-[calc(100vw-24px)]"
      busy={busy}
      aria-labelledby={`${id}-add-title`}
      onClose={() => {
        if (closed.current) return;
        closed.current = true;
        onClose();
      }}
    >
      <form
        className="flex min-h-0 flex-1 flex-col overflow-clip"
        onSubmit={(event) => void submit(event)}
        onChange={() => setError(null)}
        aria-busy={busy}
        noValidate
      >
        <div className="shrink-0 border-b border-line px-6 pb-3.5 pt-[18px] max-compact:px-4 max-compact:pb-3 max-compact:pt-3.5 [@media(max-height:660px)]:px-4 [@media(max-height:660px)]:pb-3 [@media(max-height:660px)]:pt-3.5">
          <DialogHeader>
            <div className="min-w-0">
              <DialogTitle className="m-0 flex items-center gap-3" id={`${id}-add-title`}>
                {preset && (
                  <img
                    src={logo(preset.id)}
                    width={28}
                    height={28}
                    alt=""
                    className="shrink-0 object-contain"
                  />
                )}
                {preset ? `Add ${preset.title}` : "Custom server"}
              </DialogTitle>
              {preset && (
                <HelpText className="mb-0 mt-1">
                  {kindLabel(kind)} · {preset.description}
                </HelpText>
              )}
            </div>
            <DialogClose label="Close add server dialog" />
          </DialogHeader>
        </div>
        <div
          className="min-h-0 flex-1 scroll-py-6 overflow-y-auto px-6 py-5 max-compact:p-4 [@media(max-height:660px)]:p-4"
          ref={body}
        >
          {error?.kind === "failure" && (
            <ErrorBanner title="Couldn’t add this server.">
              <p>{error.message}</p>
            </ErrorBanner>
          )}
          {error?.kind === "validation" && (
            <Banner as="p" variant="inline-error">
              {error.message}
            </Banner>
          )}
          <Fieldset framed={false} disabled={busy}>
            <legend className="sr-only">Server details</legend>
            {!preset && (
              <Fieldset framed={false}>
                <legend className="mb-2 block max-w-full px-[7px] text-body-sm font-[650] [overflow-wrap:anywhere]">
                  What did the provider give you?
                </legend>
                <div className="options three grid grid-cols-[repeat(3,minmax(0,1fr))] gap-3 [&_.option-body]:gap-1 [&_.option-title_strong]:text-body-sm [&_.option]:gap-0 [&_.option]:px-3.5 [&_.option]:py-3">
                  {KINDS.map((option) => (
                    <OptionCard
                      key={option.kind}
                      type="radio"
                      name={`${id}-kind`}
                      value={option.kind}
                      checked={kind === option.kind}
                      onChange={() => {
                        setKind(option.kind);
                        setError(null);
                      }}
                      title={<strong>{option.label}</strong>}
                      description={option.description}
                    />
                  ))}
                </div>
              </Fieldset>
            )}
            <HelpText className={preset ? "mb-3.5 mt-0" : "mb-3.5 mt-3"}>
              {kind === "remote"
                ? "Use the provider’s MCP endpoint. If sign-in is required, Docker opens your browser."
                : kind === "manifest"
                  ? "Docker must be running. The container runs on this computer, outside the sandbox."
                  : "This program runs outside the sandbox with your access to this computer."}
            </HelpText>
            {kind === "remote" && (
              <>
                <div className="mb-4 grid grid-cols-[minmax(0,1fr)_minmax(0,1.85fr)] items-start gap-x-[18px] gap-y-3.5 [&_.field]:mb-0 max-narrow:grid-cols-[minmax(0,1fr)]">
                  {nameField}
                  <TextField
                    id={`${id}-remote-url`}
                    label="Server URL"
                    type="url"
                    value={url}
                    placeholder="https://mcp.example.com/mcp"
                    validate={validateWith((value) => urlError(value.trim(), "server"))}
                    showValidation={error?.kind === "validation"}
                    onChange={(event) => setRemoteUrl(event.target.value)}
                    help="Include any provider-specific path and query settings here. Use headers for secrets."
                  />
                </div>
                {preset && (
                  <EndpointSettings
                    id={preset.id}
                    title={preset.title}
                    url={remoteUrl}
                    onChange={setRemoteUrl}
                    token={apiToken}
                    onToken={handleApiTokenChange}
                  />
                )}
                <RemoteSettings
                  value={remote}
                  syncedHeaders={Boolean(authPrefix)}
                  onChange={setRemote}
                />
              </>
            )}
            {kind === "manifest" && (
              <div className="mb-4 grid grid-cols-[minmax(0,1fr)_minmax(0,1.85fr)] items-start gap-x-[18px] gap-y-3.5 [&_.field]:mb-0 max-narrow:grid-cols-[minmax(0,1fr)]">
                {nameField}
                <TextField
                  id={`${id}-manifest-url`}
                  label="Package URL"
                  type="url"
                  value={url}
                  placeholder="https://example.com/mcp-manifest.json"
                  validate={validateWith((value) => urlError(value.trim(), "package"))}
                  showValidation={error?.kind === "validation"}
                  onChange={(event) => setManifestUrl(event.target.value)}
                  help="Use a registry entry or a server.json or server.yaml URL for an OCI stdio package. For an image name, choose Local app and use docker."
                />
              </div>
            )}
            {kind === "command" && !local && (
              <div className="grid grid-cols-2 items-start gap-x-[18px] gap-y-3.5 [&_.field]:mb-0 max-narrow:grid-cols-[minmax(0,1fr)]">
                {nameField}
              </div>
            )}
            {local && (
              <>
                <HelpText className="-mt-1.5 mb-3.5">{local.instructions}</HelpText>
                <div className="grid grid-cols-2 items-start gap-x-[18px] gap-y-3.5 [&_.field]:mb-0 max-narrow:grid-cols-[minmax(0,1fr)]">
                  {nameField}
                  {local.organization && (
                    <TextField
                      label="Organization"
                      value={organization}
                      validate={validateWith((value) =>
                        ORGANIZATION_PATTERN.test(value.trim())
                          ? null
                          : "Enter only your Azure DevOps organization name, such as contoso.",
                      )}
                      showValidation={error?.kind === "validation"}
                      onChange={(event) => setOrganization(event.target.value)}
                      placeholder="contoso"
                      help="For dev.azure.com/contoso, enter contoso."
                    />
                  )}
                  {local.secret && !githubOAuth && (
                    <SecretField
                      label={local.secret.label}
                      value={secret}
                      onChange={(event) => setEnv(local.secret!.key, event.target.value)}
                      help="Stored in your operating system’s credential manager."
                    />
                  )}
                </div>
                <LocalSettings
                  id={local.id}
                  title={local.title}
                  envRows={envRows}
                  mode={mode}
                  onEnvChange={setEnv}
                  onAuthChange={handleAuthChange}
                  onPatChange={handlePatChange}
                  onDomainsChange={(domainsValue) =>
                    setMode((current) => ({ ...current, domains: domainsValue }))
                  }
                  onGitHubOAuthChange={handleGitHubOAuthChange}
                  onReadOnlyChange={(readOnly) => setMode((current) => ({ ...current, readOnly }))}
                />
                <code className="my-3.5 block select-text rounded-md border border-line bg-surface-soft px-3.5 py-[11px] [overflow-wrap:anywhere]">
                  {[command, ...commandArgs].join(" ")}
                </code>
              </>
            )}
            {kind === "command" && (
              <Disclosure
                tone="panel"
                className="mt-3.5"
                open={!local}
                summary={local ? "Advanced" : "Launch settings"}
                meta={
                  variableCount > 0
                    ? `${variableCount} ${variableCount === 1 ? "variable" : "variables"}`
                    : undefined
                }
              >
                <div className="flex flex-col gap-3.5 rounded-b-lg bg-surface p-4 [&>.field]:m-0 [&>.fieldset]:m-0 [&>.help]:m-0">
                  <div className="grid grid-cols-2 items-start gap-x-[18px] gap-y-3.5 [&_.field]:mb-0 max-narrow:grid-cols-[minmax(0,1fr)]">
                    <TextField
                      id={`${id}-command`}
                      label="Program"
                      value={command}
                      placeholder="npx"
                      validate={validateWith((value) =>
                        value.trim() ? null : "Enter the program to run.",
                      )}
                      showValidation={error?.kind === "validation"}
                      onChange={(event) => setCommand(event.target.value)}
                      help="Just the executable or its path, such as npx, uvx or docker."
                    />
                    <TextField
                      id={`${id}-dir`}
                      inputRef={dirRef}
                      label="Folder (optional)"
                      value={dir}
                      placeholder="Absolute path to the working folder"
                      validate={validateWith((value) => absolutePathCheck(value, "folder"), {
                        optional: true,
                      })}
                      showValidation={error?.kind === "validation"}
                      onChange={(event) => setDir(event.target.value)}
                    />
                  </div>
                  <TextAreaField
                    id={`${id}-args`}
                    label="Arguments (one per line)"
                    rows={4}
                    mono
                    value={args}
                    placeholder={
                      command.trim() === "docker"
                        ? "run\n-i\n--rm\nyour/image"
                        : "-y\n@playwright/mcp@latest"
                    }
                    validate={validateWith((value) => {
                      if (
                        ["npx", "node", "docker", "uvx"].includes(command.trim()) &&
                        !value.trim()
                      ) {
                        return `Enter the arguments for ${command.trim()}, one per line.`;
                      }
                      return null;
                    })}
                    showValidation={error?.kind === "validation"}
                    onChange={(event) => setArgs(event.target.value)}
                    help={
                      <>
                        Put each flag and value on its own line. Keep secrets in Variables below.
                        {local?.organization &&
                          " Keep {organization} where the organization belongs."}
                        {local?.id === "github" &&
                          " Docker run forwards the variables below by name automatically."}
                      </>
                    }
                  />
                  <SecretRows
                    synced={Boolean(local)}
                    isSecret={(key) => !key.trim() || !nonSecretKeys.has(key.trim().toUpperCase())}
                    rows={envRows}
                    onChange={handleEnvRowsChange}
                  />
                </div>
              </Disclosure>
            )}
          </Fieldset>
        </div>
        <DialogFooter className="static bottom-auto m-0 shrink-0 px-6 py-3.5 [&_.textbtn]:mr-auto max-compact:px-4 max-compact:py-3 [@media(max-height:660px)]:px-4 [@media(max-height:660px)]:py-3">
          {onBack && (
            <Button variant="text" onClick={onBack} disabled={busy}>
              <Icon name="back" size={14} /> Catalog
            </Button>
          )}
          <Button onClick={close} disabled={busy}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" disabled={busy}>
            {busy ? (
              <>
                <Spinner /> Adding…
              </>
            ) : onBack ? (
              "Add & select"
            ) : (
              "Add server"
            )}
          </Button>
        </DialogFooter>
      </form>
    </Dialog>
  );
}
