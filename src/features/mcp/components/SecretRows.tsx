import type { McpEnvVar } from "../../../domain/mcp";
import Icon from "../../../common/components/Icon";

export type SecretRow = McpEnvVar & { id: number };

export function SecretRows({
  headers = false,
  rows,
  onChange,
}: {
  headers?: boolean;
  rows: SecretRow[];
  onChange: (rows: SecretRow[]) => void;
}) {
  const label = headers ? "HTTP header" : "Environment variable";
  const update = (id: number, patch: Partial<McpEnvVar>) =>
    onChange(rows.map((row) => (row.id === id ? { ...row, ...patch } : row)));

  return (
    <fieldset className="fieldset">
      <legend className="legend">{headers ? "HTTP headers" : "Variables"} (optional)</legend>
      <p className="help mcp-envhelp">
        {headers
          ? "Enter the complete value, including Bearer if needed. Docker stores values as host secrets. Authorization overrides OAuth."
          : "Use the variable name from the provider, such as API_KEY. Values are kept in your system credential manager."}
      </p>
      {rows.map((row, index) => (
        <div className="mcp-envrow" key={row.id}>
          <label className="field">
            <span className="sr-only">
              {label} name, row {index + 1}
            </span>
            <input
              value={row.key}
              placeholder={headers ? "Authorization" : "VARIABLE_NAME"}
              autoComplete="off"
              spellCheck={false}
              onChange={(event) => update(row.id, { key: event.target.value })}
            />
          </label>
          <label className="field">
            <span className="sr-only">
              {label} value, row {index + 1}
            </span>
            <input
              type="password"
              autoComplete="new-password"
              value={row.value}
              placeholder="Value"
              onChange={(event) => update(row.id, { value: event.target.value })}
            />
          </label>
          <button
            type="button"
            className="iconbtn mcp-envremove"
            aria-label={`Remove ${headers ? "HTTP header" : "environment variable"} ${row.key.trim() || `row ${index + 1}`}`}
            onClick={() => onChange(rows.filter((item) => item.id !== row.id))}
          >
            <Icon name="trash" size={16} />
          </button>
        </div>
      ))}
      <button
        type="button"
        className="btn small"
        onClick={() =>
          onChange([...rows, { id: (rows[rows.length - 1]?.id ?? 0) + 1, key: "", value: "" }])
        }
      >
        <Icon name="plus" size={14} /> Add {headers ? "header" : "variable"}
      </button>
    </fieldset>
  );
}
