import { useId } from "react";
import type { McpEnvVar } from "../../../domain/mcp";
import Icon from "../../../common/components/Icon";
import { SecretInput } from "../../../common/components/SecretInput";
import { nextRowId, type SecretRow } from "../envSync";

export type { SecretRow };

export function SecretRows({
  headers = false,
  synced = false,
  isSecret = () => true,
  rows,
  onChange,
}: {
  headers?: boolean;
  synced?: boolean;
  isSecret?: (key: string) => boolean;
  rows: SecretRow[];
  onChange: (rows: SecretRow[]) => void;
}) {
  const id = useId();
  const label = headers ? "HTTP header" : "Environment variable";
  const update = (rowId: number, patch: Partial<McpEnvVar>) =>
    onChange(rows.map((row) => (row.id === rowId ? { ...row, ...patch } : row)));

  const helpText = headers
    ? synced
      ? "Tokens configured above stay in sync here. Enter complete values, including Bearer if needed. Docker stores values as host secrets. Authorization overrides OAuth."
      : "Enter the complete value, including Bearer if needed. Docker stores values as host secrets. Authorization overrides OAuth."
    : synced
      ? "Variables configured above stay in sync here. Add extra variables by name; values are kept in your system credential manager."
      : "Use the variable name from the provider, such as API_KEY. Values are kept in your system credential manager.";

  return (
    <fieldset className="fieldset">
      <legend className="legend">{headers ? "HTTP headers" : "Variables"} (optional)</legend>
      <p className="help mcp-envhelp">{helpText}</p>
      {rows.map((row, index) => {
        const keyId = `${id}-key-${row.id}`;
        const valueId = `${id}-val-${row.id}`;
        const rowTitle = row.key.trim() || `row ${index + 1}`;
        const secret = headers || isSecret(row.key);
        return (
          <div className="mcp-envrow" key={row.id}>
            <div className="field">
              <label className="sr-only" htmlFor={keyId}>
                {label} name, row {index + 1}
              </label>
              <input
                id={keyId}
                value={row.key}
                placeholder={headers ? "Authorization" : "VARIABLE_NAME"}
                autoComplete="off"
                spellCheck={false}
                onChange={(event) => update(row.id, { key: event.target.value })}
              />
            </div>
            <div className="field">
              <label className="sr-only" htmlFor={valueId}>
                {label} value, row {index + 1}
              </label>
              {secret ? (
                <SecretInput
                  id={valueId}
                  value={row.value}
                  placeholder="Value"
                  onChange={(event) => update(row.id, { value: event.target.value })}
                />
              ) : (
                <input
                  id={valueId}
                  type="text"
                  autoComplete="off"
                  value={row.value}
                  placeholder="Value"
                  onChange={(event) => update(row.id, { value: event.target.value })}
                />
              )}
            </div>
            <button
              type="button"
              className="iconbtn mcp-envremove"
              aria-label={`Remove ${headers ? "HTTP header" : "environment variable"} ${rowTitle}`}
              onClick={() => onChange(rows.filter((item) => item.id !== row.id))}
            >
              <Icon name="trash" size={16} />
            </button>
          </div>
        );
      })}
      <button
        type="button"
        className="btn small"
        onClick={() => onChange([...rows, { id: nextRowId(rows), key: "", value: "" }])}
      >
        <Icon name="plus" size={14} /> Add {headers ? "header" : "variable"}
      </button>
    </fieldset>
  );
}
