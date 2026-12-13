import type { McpEnvVar } from "../../../domain/mcp";
import { azureCredentials, githubOAuth, optionGroups, type Field } from "../localOptions";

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

export function tokenHeader(id: string, token: string) {
  if (!tokenLabels[id] || !token.trim()) return null;
  const prefix = id === "sentry" ? "Sentry-Bearer" : "Bearer";
  return { key: "Authorization", value: `${prefix} ${token.trim()}` };
}

export type Settings = Record<string, string>;

export function providerVariables(id: string, values: Settings): McpEnvVar[] {
  const fields = [
    ...(localFields[id] ?? []),
    ...(optionGroups[id] ?? []).flatMap((group) => group.fields),
  ];
  if (id === "azure-devops" && values.auth === "env") fields.push(...azureCredentials);
  if (id === "github" && values.githubOAuth === "true") fields.push(...githubOAuth);
  return fields.flatMap(({ key }) => {
    const value = values[key]?.trim();
    return value ? [{ key, value }] : [];
  });
}

function Fields({
  fields,
  values,
  update,
}: {
  fields: Field[];
  values: Settings;
  update: (key: string, value: string) => void;
}) {
  return fields.map(({ key, label, hint, options, checkedValue, masked }) => {
    const value = values[key] ?? "";
    if (checkedValue)
      return (
        <label className="check" key={key}>
          <input
            type="checkbox"
            checked={value === checkedValue}
            onChange={(event) => update(key, event.target.checked ? checkedValue : "")}
          />
          {label}
        </label>
      );
    return (
      <label className="field" key={key}>
        {label}
        {options ? (
          <select value={value} onChange={(event) => update(key, event.target.value)}>
            <option value="">Provider default</option>
            {options.map((option) => (
              <option key={option}>{option}</option>
            ))}
          </select>
        ) : (
          <input
            type={masked ? "password" : "text"}
            autoComplete={masked ? "new-password" : "off"}
            placeholder={hint}
            value={value}
            onChange={(event) => update(key, event.target.value)}
          />
        )}
      </label>
    );
  });
}

export function LocalSettings({
  id,
  title,
  values,
  onChange,
}: {
  id: string;
  title: string;
  values: Settings;
  onChange: (values: Settings) => void;
}) {
  const update = (key: string, value: string) => onChange({ ...values, [key]: value });
  return (
    <details className="mcp-advanced">
      <summary>{title} settings</summary>
      {id === "azure-devops" && (
        <>
          <label className="field">
            Authentication
            <select
              value={values.auth ?? ""}
              onChange={(event) =>
                onChange({ ...values, auth: event.target.value, token: "", email: "" })
              }
            >
              <option value="">Browser sign-in</option>
              <option value="azcli">Azure CLI</option>
              <option value="env">Azure environment credentials</option>
              <option value="envvar">Bearer token</option>
              <option value="pat">Personal access token</option>
            </select>
          </label>
          {values.auth === "pat" && (
            <label className="field">
              Email
              <input
                value={values.email ?? ""}
                onChange={(event) => update("email", event.target.value)}
              />
            </label>
          )}
          {(values.auth === "envvar" || values.auth === "pat") && (
            <label className="field">
              {values.auth === "pat" ? "Personal access token" : "Bearer token"}
              <input
                type="password"
                autoComplete="new-password"
                value={values.token ?? ""}
                onChange={(event) => update("token", event.target.value)}
              />
            </label>
          )}
          {values.auth === "env" && (
            <>
              <p className="help">Leave blank to use Azure credentials already on the host.</p>
              <Fields fields={azureCredentials} values={values} update={update} />
            </>
          )}
          <label className="field">
            Tool domains
            <input
              placeholder="All domains"
              value={values.domains ?? ""}
              onChange={(event) => update("domains", event.target.value)}
            />
            <span className="help">
              Separate with commas: work, work-items, search, test-plans, repositories, wiki,
              pipelines, advanced-security. Filtered lists include core.
            </span>
          </label>
        </>
      )}
      {id === "github" && (
        <>
          <label className="check">
            <input
              type="checkbox"
              checked={values.githubOAuth === "true"}
              onChange={(event) =>
                onChange({
                  ...values,
                  githubOAuth: String(event.target.checked),
                  GITHUB_OAUTH_CALLBACK_PORT: values.GITHUB_OAUTH_CALLBACK_PORT || "8085",
                })
              }
            />
            Use browser sign-in instead of a personal access token
          </label>
          {values.githubOAuth === "true" && (
            <>
              <p className="help">
                Docker publishes the callback port on localhost. Use an available port registered
                with your app.
              </p>
              <Fields fields={githubOAuth} values={values} update={update} />
            </>
          )}
        </>
      )}
      {id === "mongodb" && (
        <label className="check">
          <input
            type="checkbox"
            checked={values.readOnly !== "false"}
            onChange={(event) => update("readOnly", String(event.target.checked))}
          />
          Read-only tools
        </label>
      )}
      <Fields fields={localFields[id] ?? []} values={values} update={update} />
      {optionGroups[id]?.map(({ title, fields }) => (
        <details className="mcp-advanced" key={title}>
          <summary>{title}</summary>
          <Fields fields={fields} values={values} update={update} />
        </details>
      ))}
    </details>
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
  const values = Object.fromEntries(
    fields.map(({ key }) => [key, endpoint.searchParams.getAll(key).join(",")]),
  );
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
    <details className="mcp-advanced">
      <summary>{title} settings</summary>
      {(fields.length > 0 || id === "linear") && (
        <p className="help">
          These options update the server URL. Leave blank for provider defaults.
        </p>
      )}
      {id === "linear" && (
        <label className="check">
          <input
            type="checkbox"
            checked={endpoint.pathname.endsWith("/readonly")}
            onChange={(event) => {
              const base = endpoint.pathname.replace(/\/readonly$/, "").replace(/\/$/, "");
              const next = new URL(url);
              next.pathname = event.target.checked ? `${base}/readonly` : base;
              onChange(next.href);
            }}
          />
          Read-only tools
        </label>
      )}
      {id === "datadog" && (
        <label className="field">
          Datadog site
          <select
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
          </select>
        </label>
      )}
      <Fields fields={fields} values={values} update={update} />
      {tokenLabels[id] && (
        <label className="field">
          {tokenLabels[id]} (optional)
          <input
            type="password"
            autoComplete="new-password"
            value={token}
            onChange={(event) => onToken(event.target.value)}
            placeholder="Leave blank to use the default sign-in"
          />
          <span className="help">
            Replaces browser sign-in. Docker keeps this header secret on the host after removal.
          </span>
        </label>
      )}
    </details>
  );
}
