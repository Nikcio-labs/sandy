import { SecretField } from "../../../common/components/SecretInput";
import { CheckboxField } from "../../../common/components/CheckboxField";
import { SelectField } from "../../../common/components/SelectField";
import { TextField } from "../../../common/components/TextField";
import {
  integerCheck,
  portCheck,
  requiredValue,
  urlCheck,
  validateWith,
} from "../../../common/lib/validation";
import { getRowValue, type SecretRow } from "../envSync";
import { azureCredentials, githubOAuth, optionGroups, type Field } from "../localOptions";
import { Disclosure } from "../../../common/components/Disclosure";
import { HelpText } from "../../../common/components/ActionBar";

const localFields: Record<string, Field[]> = {
  "azure-devops": [
    { key: "ado_mcp_project", label: "Default project", hint: "Project name or ID" },
    { key: "ado_mcp_team", label: "Default team", hint: "Team name or ID" },
  ],
  github: [
    { key: "GITHUB_READ_ONLY", label: "Read-only tools", checkedValue: "1" },
    { key: "GITHUB_LOCKDOWN_MODE", label: "Lockdown mode", checkedValue: "1" },
    { key: "GITHUB_TOOLSETS", label: "Toolsets", hint: "repos,issues,pull_requests" },
    { key: "GITHUB_TOOLS", label: "Individual tools", hint: "get_file_contents,issue_read" },
    { key: "GITHUB_HOST", label: "Enterprise host", hint: "https://github.example.com" },
    { key: "GITHUB_INSIDERS", label: "Enable Insiders features", checkedValue: "true" },
    { key: "GITHUB_MCP_SERVER_NAME", label: "Reported server name", hint: "github-mcp-server" },
    { key: "GITHUB_MCP_SERVER_TITLE", label: "Reported server title", hint: "GitHub MCP Server" },
  ],
  playwright: [
    {
      key: "PLAYWRIGHT_MCP_BROWSER",
      label: "Browser",
      options: ["chrome", "firefox", "webkit", "msedge"],
    },
    { key: "PLAYWRIGHT_MCP_HEADLESS", label: "Run headless", checkedValue: "true" },
    {
      key: "PLAYWRIGHT_MCP_ISOLATED",
      label: "Keep the browser profile in memory",
      checkedValue: "true",
    },
    { key: "PLAYWRIGHT_MCP_DEVICE", label: "Emulated device", hint: "iPhone 15" },
    { key: "PLAYWRIGHT_MCP_VIEWPORT_SIZE", label: "Viewport size", hint: "1280x720" },
    { key: "PLAYWRIGHT_MCP_CAPS", label: "Extra capabilities", hint: "vision,pdf,devtools" },
    {
      key: "PLAYWRIGHT_MCP_CONFIG",
      label: "Configuration file",
      hint: "Absolute path to the Playwright MCP JSON file",
    },
  ],
  mongodb: [
    { key: "MDB_MCP_API_CLIENT_ID", label: "Atlas client ID" },
    { key: "MDB_MCP_API_CLIENT_SECRET", label: "Atlas client secret", masked: true },
    { key: "MDB_MCP_DISABLED_TOOLS", label: "Disabled tools", hint: "Comma-separated tool names" },
    { key: "MDB_MCP_MAX_DOCUMENTS_PER_QUERY", label: "Maximum documents per query" },
    {
      key: "MDB_MCP_CONFIG",
      label: "Configuration file",
      hint: "Absolute path to the configuration file",
    },
  ],
  brave: [
    {
      key: "BRAVE_API_KEY_FILE",
      label: "API key file",
      hint: "Use a file instead of pasting a key",
    },
    { key: "BRAVE_MCP_ENABLED_TOOLS", label: "Enabled tools", hint: "Space-separated tool names" },
    {
      key: "BRAVE_MCP_DISABLED_TOOLS",
      label: "Disabled tools",
      hint: "Space-separated tool names",
    },
    {
      key: "BRAVE_MCP_LOG_LEVEL",
      label: "Log level",
      options: ["debug", "info", "notice", "warning", "error", "critical", "alert", "emergency"],
    },
  ],
  firecrawl: [
    {
      key: "FIRECRAWL_API_URL",
      label: "Self-hosted API URL",
      hint: "https://firecrawl.example.com",
    },
    { key: "FIRECRAWL_OAUTH_TOKEN", label: "OAuth token", masked: true },
    { key: "FIRECRAWL_INTEGRATION", label: "Integration name" },
    { key: "FIRECRAWL_MCP_LIBRARY_SKILLS", label: "Library skills", options: ["true", "false"] },
    { key: "FIRECRAWL_NO_SEARCH_FEEDBACK", label: "Disable search feedback", checkedValue: "1" },
    {
      key: "FIRECRAWL_NO_ENDPOINT_FEEDBACK",
      label: "Disable endpoint feedback",
      checkedValue: "1",
    },
  ],
  perplexity: [
    { key: "PERPLEXITY_BASE_URL", label: "API base URL", hint: "https://api.perplexity.ai" },
    { key: "PERPLEXITY_TIMEOUT_MS", label: "Timeout (ms)", hint: "300000" },
    {
      key: "PERPLEXITY_LOG_LEVEL",
      label: "Log level",
      options: ["DEBUG", "INFO", "WARN", "ERROR"],
    },
    { key: "PERPLEXITY_PROXY", label: "Proxy URL", masked: true },
  ],
};

const queryFields: Record<string, Field[]> = {
  "microsoft-learn": [
    { key: "maxTokenBudget", label: "Search response token budget", hint: "2000" },
  ],
  huggingface: [
    { key: "bouquet", label: "Tool profile", options: ["openai", "ptc"] },
    { key: "no_image_content", label: "Omit image content", checkedValue: "true" },
  ],
  posthog: [
    { key: "organization_id", label: "Organization ID" },
    { key: "project_id", label: "Project ID" },
    { key: "mode", label: "Mode", options: ["cli", "tools"] },
    { key: "readonly", label: "Read-only tools", checkedValue: "true" },
    { key: "features", label: "Feature groups", hint: "flags,dashboards,insights" },
    { key: "tools", label: "Tools", hint: "dashboard-get,feature-flag-get-all" },
    { key: "resources", label: "Resources", hint: "feature-flags,docs or none" },
  ],
  atlassian: [{ key: "tools", label: "Expose all tools as a flat list", checkedValue: "all" }],
  datadog: [{ key: "toolsets", label: "Toolsets", hint: "apm,llmobs or all" }],
  supabase: [
    { key: "project_ref", label: "Project reference", hint: "Leave blank for account access" },
    { key: "read_only", label: "Read-only tools", checkedValue: "true" },
    { key: "features", label: "Feature groups", hint: "database,docs" },
    {
      key: "skip_elicitations",
      label: "Tools to run without form confirmation",
      hint: "Comma-separated names. Leave empty to keep confirmations.",
    },
  ],
  neon: [
    { key: "projectId", label: "Project ID" },
    { key: "roleName", label: "Database role", hint: "app_reader" },
    { key: "readonly", label: "Read-only tools", checkedValue: "true" },
    { key: "category", label: "Tool categories", hint: "querying,schema" },
    { key: "secrets", label: "Secrets in tool results", options: ["none", "setup", "all"] },
  ],
  sentry: [
    { key: "skills", label: "Enabled skills", hint: "inspect,triage" },
    { key: "disable-skills", label: "Disabled skills", hint: "seer" },
  ],
};

const datadogSites: Record<string, string> = {
  US1: "mcp.datadoghq.com",
  US3: "mcp.us3.datadoghq.com",
  US5: "mcp.us5.datadoghq.com",
  EU1: "mcp.datadoghq.eu",
  AP1: "mcp.ap1.datadoghq.com",
  AP2: "mcp.ap2.datadoghq.com",
  UK1: "mcp.uk1.datadoghq.com",
};

const tokenLabels: Record<string, string> = {
  neon: "Neon API key",
  posthog: "PostHog API key",
  linear: "Linear API key",
  sentry: "Sentry access token",
  context7: "Context7 API key",
  stripe: "Stripe agent API key",
  supabase: "Supabase access token",
  datadog: "Datadog access token",
  atlassian: "Atlassian service account key",
  huggingface: "Hugging Face access token",
};

export const AZURE_AUTH_ENV_KEYS = [
  ...azureCredentials.map(({ key }) => key),
  "ADO_MCP_AUTH_TOKEN",
  "PERSONAL_ACCESS_TOKEN",
];

export const GITHUB_OAUTH_ENV_KEYS = githubOAuth.map(({ key }) => key);

export function tokenPrefix(id: string): string | null {
  if (!tokenLabels[id]) return null;
  return id === "sentry" ? "Sentry-Bearer" : "Bearer";
}

function allLocalFields(id: string): Field[] {
  const fields = [
    ...(localFields[id] ?? []),
    ...(optionGroups[id] ?? []).flatMap((group) => group.fields),
  ];
  if (id === "azure-devops") fields.push(...azureCredentials);
  if (id === "github") fields.push(...githubOAuth);
  return fields;
}

/** Uppercased variable names whose catalog controls are plain text, not secrets. */
export function nonSecretLocalKeys(id: string): Set<string> {
  return new Set(
    allLocalFields(id)
      .filter((field) => !field.masked)
      .map((field) => field.key.toUpperCase()),
  );
}

/** Uppercased variable names owned by a local preset's guided configuration. */
export function presetLocalKeys(id: string, secretKey?: string): Set<string> {
  const keys = new Set(allLocalFields(id).map((field) => field.key.toUpperCase()));
  if (secretKey) keys.add(secretKey.toUpperCase());
  if (id === "azure-devops") {
    keys.add("ADO_MCP_AUTH_TOKEN");
    keys.add("PERSONAL_ACCESS_TOKEN");
  }
  return keys;
}

export type LocalModeState = {
  auth: string;
  email: string;
  token: string;
  domains: string;
  githubOAuth: boolean;
  readOnly: boolean;
};

/** The catalog carries option labels and hints, not input types. Derive live checks from well-known provider variable names so a mistyped port or URL is caught before the command is generated. */
function textValidation(key: string) {
  const name = key.toUpperCase();
  if (name.endsWith("_URL") || name === "GITHUB_HOST") {
    return validateWith((value) => urlCheck(value, "a URL"), { optional: true });
  }
  if (name.endsWith("_PORT") || name.includes("CALLBACK_PORT")) {
    return validateWith(portCheck, { optional: true });
  }
  if (name.endsWith("_MS") || name === "MAXTOKENBUDGET" || name.includes("MAX_DOCUMENTS")) {
    return validateWith(integerCheck, { optional: true });
  }
  if (name === "PLAYWRIGHT_MCP_VIEWPORT_SIZE") {
    return validateWith(
      (value) => (/^\d+x\d+$/.test(value) ? null : "Use width×height, such as 1280x720."),
      { optional: true },
    );
  }
  return undefined;
}

function domainListCheck(value: string): string | null {
  const domains = value.split(/[,\s]+/).filter(Boolean);
  if (!domains.length) return null;
  return domains.every((domain) => /^[a-z][a-z-]*$/.test(domain))
    ? null
    : "Use comma-separated lowercase domain names, such as work, search.";
}

function Fields({
  fields,
  valueOf,
  update,
}: {
  fields: Field[];
  valueOf: (key: string) => string;
  update: (key: string, value: string) => void;
}) {
  const checks = fields.filter((field) => Boolean(field.checkedValue));
  const inputs = fields.filter((field) => !field.checkedValue);

  return (
    <>
      {checks.length > 0 && (
        <div className="grid grid-cols-2 items-center gap-x-[18px] gap-y-1 [&_.check]:min-h-[32px] max-narrow:grid-cols-[minmax(0,1fr)]">
          {checks.map(({ key, label, checkedValue }) => (
            <CheckboxField
              key={key}
              label={label}
              checked={valueOf(key) === checkedValue}
              onChange={(event) => update(key, event.target.checked ? checkedValue! : "")}
            />
          ))}
        </div>
      )}
      {inputs.length > 0 && (
        <div className="grid grid-cols-2 items-start gap-x-[18px] gap-y-3.5 [&_.field]:mb-0 max-narrow:grid-cols-[minmax(0,1fr)]">
          {inputs.map(({ key, label, hint, options, masked }) => {
            const value = valueOf(key);
            if (masked) {
              return (
                <SecretField
                  key={key}
                  label={label}
                  placeholder={hint}
                  value={value}
                  onChange={(event) => update(key, event.target.value)}
                />
              );
            }
            if (options) {
              return (
                <SelectField
                  key={key}
                  label={label}
                  value={value}
                  onChange={(event) => update(key, event.target.value)}
                >
                  <option value="">Provider default</option>
                  {options.map((option) => (
                    <option key={option}>{option}</option>
                  ))}
                </SelectField>
              );
            }
            return (
              <TextField
                key={key}
                label={label}
                type="text"
                autoComplete="off"
                placeholder={hint}
                value={value}
                validate={textValidation(key)}
                onChange={(event) => update(key, event.target.value)}
              />
            );
          })}
        </div>
      )}
    </>
  );
}

export function LocalSettings({
  id,
  title,
  envRows,
  mode,
  onEnvChange,
  onAuthChange,
  onPatChange,
  onDomainsChange,
  onGitHubOAuthChange,
  onReadOnlyChange,
}: {
  id: string;
  title: string;
  envRows: SecretRow[];
  mode: LocalModeState;
  onEnvChange: (key: string, value: string) => void;
  onAuthChange: (auth: string) => void;
  onPatChange: (email: string, token: string) => void;
  onDomainsChange: (domains: string) => void;
  onGitHubOAuthChange: (enabled: boolean) => void;
  onReadOnlyChange: (readOnly: boolean) => void;
}) {
  const valueOf = (key: string) => getRowValue(envRows, key);

  return (
    <Disclosure tone="panel" className="mt-3.5" summary={`${title} settings`}>
      <div className="flex flex-col gap-3.5 rounded-b-lg bg-surface p-4 [&>.field]:m-0 [&>.fieldset]:m-0 [&>.help]:m-0">
        {id === "azure-devops" && (
          <>
            <div className="grid grid-cols-2 items-start gap-x-[18px] gap-y-3.5 [&_.field]:mb-0 max-narrow:grid-cols-[minmax(0,1fr)]">
              <SelectField
                label="Authentication"
                value={mode.auth}
                onChange={(event) => onAuthChange(event.target.value)}
              >
                <option value="">Browser sign-in</option>
                <option value="azcli">Azure CLI</option>
                <option value="env">Azure environment credentials</option>
                <option value="envvar">Bearer token</option>
                <option value="pat">Personal access token</option>
              </SelectField>
              {mode.auth === "envvar" && (
                <SecretField
                  label="Bearer token"
                  value={valueOf("ADO_MCP_AUTH_TOKEN")}
                  onChange={(event) => onEnvChange("ADO_MCP_AUTH_TOKEN", event.target.value)}
                />
              )}
              {mode.auth === "pat" && (
                <>
                  <TextField
                    label="Email"
                    value={mode.email}
                    validate={requiredValue}
                    onChange={(event) => onPatChange(event.target.value, mode.token)}
                  />
                  <SecretField
                    label="Personal access token"
                    value={mode.token}
                    onChange={(event) => onPatChange(mode.email, event.target.value)}
                  />
                </>
              )}
              <TextField
                containerClassName="col-span-full"
                label="Tool domains"
                placeholder="All domains"
                value={mode.domains}
                validate={validateWith(domainListCheck, { optional: true })}
                onChange={(event) => onDomainsChange(event.target.value)}
                help="Separate with commas: work, work-items, search, test-plans, repositories, wiki, pipelines, advanced-security. Filtered lists include core."
              />
            </div>
            {mode.auth === "env" && (
              <>
                <HelpText>Leave blank to use Azure credentials already on the host.</HelpText>
                <Fields fields={azureCredentials} valueOf={valueOf} update={onEnvChange} />
              </>
            )}
          </>
        )}
        {id === "github" && (
          <>
            <CheckboxField
              label="Use browser sign-in instead of a personal access token"
              checked={mode.githubOAuth}
              onChange={(event) => onGitHubOAuthChange(event.target.checked)}
            />
            {mode.githubOAuth && (
              <>
                <HelpText>
                  Docker publishes the callback port on localhost. Use an available port registered
                  with your app.
                </HelpText>
                <Fields fields={githubOAuth} valueOf={valueOf} update={onEnvChange} />
              </>
            )}
          </>
        )}
        {id === "mongodb" && (
          <CheckboxField
            label="Read-only tools"
            checked={mode.readOnly}
            onChange={(event) => onReadOnlyChange(event.target.checked)}
          />
        )}
        <Fields fields={localFields[id] ?? []} valueOf={valueOf} update={onEnvChange} />
        {optionGroups[id]?.map(({ title: groupTitle, fields }) => (
          <Disclosure tone="panel" key={groupTitle} summary={groupTitle}>
            <div className="flex flex-col gap-3.5 rounded-b-lg bg-surface p-4 [&>.field]:m-0 [&>.fieldset]:m-0 [&>.help]:m-0">
              <Fields fields={fields} valueOf={valueOf} update={onEnvChange} />
            </div>
          </Disclosure>
        ))}
      </div>
    </Disclosure>
  );
}

export function EndpointSettings({
  id,
  title,
  url,
  onChange,
  token,
  onToken,
}: {
  id: string;
  title: string;
  url: string;
  onChange: (url: string) => void;
  token: string;
  onToken: (token: string) => void;
}) {
  const fields = queryFields[id] ?? [];
  if (!fields.length && !tokenLabels[id]) return null;
  if (!URL.canParse(url)) return null;
  const endpoint = new URL(url);
  const valueOf = (key: string) => endpoint.searchParams.getAll(key).join(",");
  const update = (key: string, value: string) => {
    const next = new URL(url);
    const params = next.searchParams;
    params.delete(key);
    if (value) {
      for (const part of key === "category" ? value.split(",") : [value]) params.append(key, part);
    }
    onChange(next.href);
  };
  return (
    <Disclosure tone="panel" className="mt-3.5" summary={`${title} settings`}>
      <div className="flex flex-col gap-3.5 rounded-b-lg bg-surface p-4 [&>.field]:m-0 [&>.fieldset]:m-0 [&>.help]:m-0">
        {(fields.length > 0 || id === "linear") && (
          <HelpText>
            These options update the server URL. Leave blank for provider defaults.
          </HelpText>
        )}
        {id === "linear" && (
          <CheckboxField
            label="Read-only tools"
            checked={endpoint.pathname.endsWith("/readonly")}
            onChange={(event) => {
              const base = endpoint.pathname.replace(/\/readonly$/, "").replace(/\/$/, "");
              const next = new URL(url);
              next.pathname = event.target.checked ? `${base}/readonly` : base;
              onChange(next.href);
            }}
          />
        )}
        {id === "datadog" && (
          <div className="grid grid-cols-2 items-start gap-x-[18px] gap-y-3.5 [&_.field]:mb-0 max-narrow:grid-cols-[minmax(0,1fr)]">
            <SelectField
              label="Datadog site"
              value={endpoint.hostname}
              onChange={(event) => {
                const next = new URL(url);
                next.hostname = event.target.value;
                onChange(next.href);
              }}
            >
              {!Object.values(datadogSites).includes(endpoint.hostname) && (
                <option value={endpoint.hostname}>Custom</option>
              )}
              {Object.entries(datadogSites).map(([name, host]) => (
                <option key={host} value={host}>
                  {name}
                </option>
              ))}
            </SelectField>
          </div>
        )}
        <Fields fields={fields} valueOf={valueOf} update={update} />
        {tokenLabels[id] && (
          <SecretField
            label={`${tokenLabels[id]} (optional)`}
            value={token}
            onChange={(event) => onToken(event.target.value)}
            placeholder="Leave blank to use the default sign-in"
            help="Replaces browser sign-in and stays in sync with the Authorization header under Advanced. Docker keeps this header secret on the host after removal."
          />
        )}
      </div>
    </Disclosure>
  );
}
