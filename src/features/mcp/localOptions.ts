export type Field = {
  key: string;
  label: string;
  hint?: string;
  options?: string[];
  checkedValue?: string;
  masked?: boolean;
};

type Group = { title: string; fields: Field[] };

export const githubOAuth: Field[] = [
  { key: "GITHUB_OAUTH_CALLBACK_PORT", label: "Callback port", hint: "8085" },
  { key: "GITHUB_OAUTH_CLIENT_ID", label: "OAuth client ID", hint: "Optional for GitHub.com" },
  { key: "GITHUB_OAUTH_CLIENT_SECRET", label: "OAuth client secret", masked: true },
  { key: "GITHUB_OAUTH_SCOPES", label: "OAuth scopes", hint: "repo,read:org" },
];

export const azureCredentials: Field[] = [
  { key: "AZURE_TENANT_ID", label: "Tenant ID" },
  { key: "AZURE_CLIENT_ID", label: "Client ID" },
  { key: "AZURE_CLIENT_SECRET", label: "Client secret", masked: true },
];

// These presets run on stdio. HTTP listener and session-server options do not
// apply to a process connected to the gateway through its standard streams.
export const optionGroups: Record<string, Group[]> = {
  playwright: [
    {
      title: "Browser connection",
      fields: [
        { key: "PLAYWRIGHT_MCP_EXECUTABLE_PATH", label: "Browser executable" },
        { key: "PLAYWRIGHT_MCP_USER_DATA_DIR", label: "User data folder" },
        {
          key: "PLAYWRIGHT_MCP_STORAGE_STATE",
          label: "Storage state file",
          hint: "For isolated sessions",
        },
        { key: "PLAYWRIGHT_MCP_CDP_ENDPOINT", label: "Chrome DevTools endpoint", masked: true },
        { key: "PLAYWRIGHT_MCP_CDP_HEADERS", label: "Chrome DevTools headers", masked: true },
        { key: "PLAYWRIGHT_MCP_CDP_TIMEOUT", label: "Connection timeout (ms)", hint: "30000" },
        {
          key: "PLAYWRIGHT_MCP_BIND",
          label: "Shared browser name",
          hint: "Allow other Playwright clients to connect",
        },
        { key: "PLAYWRIGHT_MCP_IDLE_TIMEOUT", label: "Idle timeout (ms)" },
      ],
    },
    {
      title: "Extension and tabs",
      fields: [
        {
          key: "PLAYWRIGHT_MCP_EXTENSION",
          label: "Connect through the Playwright extension",
          checkedValue: "true",
        },
        { key: "PLAYWRIGHT_MCP_EXTENSION_TOKEN", label: "Extension token", masked: true },
        { key: "PLAYWRIGHT_MCP_PROFILE_DIR_NAME", label: "Profile directory name" },
        {
          key: "PLAYWRIGHT_MCP_BACKGROUND",
          label: "Keep controlled tabs in the background",
          checkedValue: "true",
        },
        {
          key: "PLAYWRIGHT_MCP_CLOSE_TABS_ON_DISCONNECT",
          label: "Close tabs on disconnect",
          checkedValue: "true",
        },
        { key: "PLAYWRIGHT_MCP_NO_TAB_GROUP", label: "Don’t group tabs", checkedValue: "true" },
        { key: "PLAYWRIGHT_MCP_SESSION_NAME", label: "Session name" },
        {
          key: "PLAYWRIGHT_MCP_SESSION_COLOR",
          label: "Session color",
          options: ["blue", "red", "yellow", "green", "pink", "purple", "cyan", "orange"],
        },
        { key: "PLAYWRIGHT_MCP_RESUME_SESSION", label: "Resume session", checkedValue: "true" },
      ],
    },
    {
      title: "Network and permissions",
      fields: [
        {
          key: "PLAYWRIGHT_MCP_ALLOWED_ORIGINS",
          label: "Allowed origins",
          hint: "Separate origins with semicolons",
        },
        {
          key: "PLAYWRIGHT_MCP_BLOCKED_ORIGINS",
          label: "Blocked origins",
          hint: "Separate origins with semicolons",
        },
        { key: "PLAYWRIGHT_MCP_PROXY_SERVER", label: "Proxy server", masked: true },
        {
          key: "PLAYWRIGHT_MCP_PROXY_BYPASS",
          label: "Proxy bypass domains",
          hint: "Comma-separated domains",
        },
        {
          key: "PLAYWRIGHT_MCP_GRANT_PERMISSIONS",
          label: "Browser permissions",
          hint: "geolocation,clipboard-read",
        },
        {
          key: "PLAYWRIGHT_MCP_BLOCK_SERVICE_WORKERS",
          label: "Block service workers",
          checkedValue: "true",
        },
        {
          key: "PLAYWRIGHT_MCP_IGNORE_HTTPS_ERRORS",
          label: "Ignore HTTPS errors",
          checkedValue: "true",
        },
        {
          key: "PLAYWRIGHT_MCP_SANDBOX",
          label: "Browser process sandbox",
          options: ["true", "false"],
        },
        {
          key: "PLAYWRIGHT_MCP_IGNORE_ROOTS",
          label: "Use the working folder as the workspace root",
          checkedValue: "true",
        },
        {
          key: "PLAYWRIGHT_MCP_ALLOW_UNRESTRICTED_FILE_ACCESS",
          label: "Allow file access outside workspace roots",
          checkedValue: "true",
        },
        {
          key: "PLAYWRIGHT_MCP_SECRETS_FILE",
          label: "Secrets file",
          hint: "Path to a dotenv file",
        },
        {
          key: "PLAYWRIGHT_MCP_REDACT_URL_PARAMS",
          label: "URL parameters to redact",
          hint: "access_token,code",
        },
      ],
    },
    {
      title: "Pages and actions",
      fields: [
        {
          key: "PLAYWRIGHT_MCP_MOBILE",
          label: "Emulate a generic mobile device",
          checkedValue: "true",
        },
        { key: "PLAYWRIGHT_MCP_USER_AGENT", label: "User agent" },
        {
          key: "PLAYWRIGHT_MCP_INIT_PAGE",
          label: "Page setup file",
          hint: "Path to a TypeScript file",
        },
        {
          key: "PLAYWRIGHT_MCP_INIT_SCRIPT",
          label: "Initialization script",
          hint: "Path to a JavaScript file",
        },
        {
          key: "PLAYWRIGHT_MCP_WEBMCP",
          label: "Expose WebMCP page tools",
          options: ["true", "false"],
        },
        {
          key: "PLAYWRIGHT_MCP_TEST_ID_ATTRIBUTE",
          label: "Test ID attribute",
          hint: "data-testid",
        },
        { key: "PLAYWRIGHT_MCP_TIMEOUT_ACTION", label: "Action timeout (ms)", hint: "5000" },
        {
          key: "PLAYWRIGHT_MCP_TIMEOUT_NAVIGATION",
          label: "Navigation timeout (ms)",
          hint: "60000",
        },
        { key: "PLAYWRIGHT_MCP_TIMEOUT_SETTLE", label: "Settle timeout (ms)" },
      ],
    },
    {
      title: "Output and code generation",
      fields: [
        { key: "PLAYWRIGHT_MCP_OUTPUT_DIR", label: "Output folder" },
        { key: "PLAYWRIGHT_MCP_OUTPUT_MAX_SIZE", label: "Maximum output size (bytes)" },
        {
          key: "PLAYWRIGHT_MCP_FILE_PATHS",
          label: "File paths",
          options: ["relative", "absolute"],
        },
        {
          key: "PLAYWRIGHT_MCP_IMAGE_RESPONSES",
          label: "Image responses",
          options: ["allow", "omit", "only"],
        },
        {
          key: "PLAYWRIGHT_MCP_CONSOLE_LEVEL",
          label: "Console level",
          options: ["error", "warning", "info", "debug"],
        },
        {
          key: "PLAYWRIGHT_MCP_CODEGEN",
          label: "Code generation",
          options: ["typescript", "python", "java", "csharp", "none"],
        },
      ],
    },
  ],
  mongodb: [
    {
      title: "Connections and tools",
      fields: [
        {
          key: "MDB_MCP_CONNECTION_STRINGS",
          label: "Named connections",
          hint: 'JSON object, e.g. {"analytics":"mongodb://…"}',
          masked: true,
        },
        { key: "MDB_MCP_MAX_ACTIVE_CONNECTIONS", label: "Maximum active connections", hint: "10" },
        {
          key: "MDB_MCP_ATLAS_TEMPORARY_DATABASE_USER_LIFETIME_MS",
          label: "Temporary Atlas user lifetime (ms)",
        },
        {
          key: "MDB_MCP_CONFIRMATION_REQUIRED_TOOLS",
          label: "Tools requiring confirmation",
          hint: "Comma-separated tool names",
        },
        {
          key: "MDB_MCP_PREVIEW_FEATURES",
          label: "Preview features",
          hint: "Comma-separated feature names",
        },
        { key: "MDB_MCP_VOYAGE_API_KEY", label: "Voyage API key", masked: true },
        { key: "MDB_MCP_ASSISTANT_BASE_URL", label: "Assistant API base URL" },
      ],
    },
    {
      title: "Query limits and timeouts",
      fields: [
        { key: "MDB_MCP_MAX_BYTES_PER_QUERY", label: "Maximum bytes per query" },
        { key: "MDB_MCP_INDEX_CHECK", label: "Require indexed queries", checkedValue: "true" },
        {
          key: "MDB_MCP_DISABLE_SERVER_SIDE_JS",
          label: "Disable server-side JavaScript",
          options: ["true", "false"],
        },
        {
          key: "MDB_MCP_DISABLE_UNTRUSTED_DATA_WARNING",
          label: "Hide untrusted data warnings",
          checkedValue: "true",
        },
        { key: "MDB_MCP_TIMEOUT_MS", label: "Operation timeout (ms)" },
        { key: "MDB_MCP_QUERY_COUNT_TIMEOUT_MS", label: "Query count timeout (ms)" },
        { key: "MDB_MCP_AGGREGATION_COUNT_TIMEOUT_MS", label: "Aggregation count timeout (ms)" },
        { key: "MDB_MCP_CONNECTION_CONNECT_TIMEOUT_MS", label: "Connection timeout (ms)" },
        { key: "MDB_MCP_CONNECTION_IDLE_TIMEOUT_MS", label: "Idle connection timeout (ms)" },
        { key: "MDB_MCP_ELICITATION_TIMEOUT_MS", label: "Confirmation timeout (ms)" },
      ],
    },
    {
      title: "Exports and logging",
      fields: [
        { key: "MDB_MCP_EXPORTS_PATH", label: "Exports folder" },
        { key: "MDB_MCP_EXPORT_TIMEOUT_MS", label: "Export lifetime (ms)" },
        { key: "MDB_MCP_EXPORT_CLEANUP_INTERVAL_MS", label: "Export cleanup interval (ms)" },
        { key: "MDB_MCP_LOG_PATH", label: "Log folder" },
        { key: "MDB_MCP_LOGGERS", label: "Log destinations", hint: "disk,mcp" },
        { key: "MDB_MCP_MCP_CLIENT_LOG_LEVEL", label: "Client log level", hint: "debug" },
        { key: "MDB_MCP_TELEMETRY", label: "Telemetry", options: ["enabled", "disabled"] },
      ],
    },
  ],
};
