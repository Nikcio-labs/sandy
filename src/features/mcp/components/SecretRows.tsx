import { useId } from "react";
import { Button } from "../../../common/components/Button";
import type { McpEnvVar } from "../../../domain/mcp";
import Icon from "../../../common/components/Icon";
import { FieldFeedback, fieldStateClass } from "../../../common/components/Field";
import { SecretInput } from "../../../common/components/SecretInput";
import { TextField } from "../../../common/components/TextField";
import {
  envVariableNameCheck,
  httpHeaderNameCheck,
  invalid,
  neutral,
  valid,
  type FieldValidation,
} from "../../../common/lib/validation";
import { nextRowId, secretRowValueValidation, type SecretRow } from "../envSync";
import { Fieldset, HelpText } from "../../../common/components/ActionBar";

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

  const keyValidation = (row: SecretRow, value: string): FieldValidation => {
    const trimmed = value.trim();
    if (!trimmed) {
      return row.value ? invalid("Add a name for this value.") : neutral();
    }
    const problem = headers ? httpHeaderNameCheck(trimmed) : envVariableNameCheck(trimmed);
    if (problem) return invalid(problem);
    const duplicate = rows.some(
      (other) =>
        other.id !== row.id &&
        other.key.trim() &&
        other.key.trim().toUpperCase() === trimmed.toUpperCase(),
    );
    return duplicate ? invalid("This name is already used in another row.") : valid();
  };

  const valueValidation = (row: SecretRow, value: string): FieldValidation =>
    secretRowValueValidation(row.key, value);

  const helpText = headers
    ? synced
      ? "Tokens configured above stay in sync here. Enter complete values, including Bearer if needed. Docker stores values as host secrets. Authorization overrides OAuth."
      : "Enter the complete value, including Bearer if needed. Docker stores values as host secrets. Authorization overrides OAuth."
    : synced
      ? "Variables configured above stay in sync here. Add extra variables by name; values are kept in your system credential manager."
      : "Use the variable name from the provider, such as API_KEY. Values are kept in your system credential manager.";

  return (
    <Fieldset>
      <legend className="max-w-full px-[7px] text-body-sm font-[650] [overflow-wrap:anywhere]">
        {headers ? "HTTP headers" : "Variables"} (optional)
      </legend>
      <HelpText className="mb-3 mt-0">{helpText}</HelpText>
      {rows.map((row, index) => {
        const keyId = `${id}-key-${row.id}`;
        const valueId = `${id}-val-${row.id}`;
        const rowTitle = row.key.trim() || `row ${index + 1}`;
        const secret = headers || isSecret(row.key);
        return (
          <div
            className="mcp-envrow mb-2.5 grid grid-cols-[minmax(0,1fr)_minmax(0,1.35fr)_auto] items-end gap-2 [&_.field]:mb-0 max-narrow:grid-cols-[minmax(0,1fr)]"
            key={row.id}
            data-secret-row={row.id}
          >
            <TextField
              id={keyId}
              hideLabel
              label={`${label} name, row ${index + 1}`}
              value={row.key}
              placeholder={headers ? "Authorization" : "VARIABLE_NAME"}
              autoComplete="off"
              spellCheck={false}
              validation={keyValidation(row, row.key)}
              onChange={(event) => update(row.id, { key: event.target.value })}
            />
            {secret ? (
              <div
                className={`field mcp-env-value${fieldStateClass(valueValidation(row, row.value))}`}
              >
                <label className="sr-only" htmlFor={valueId}>
                  {label} value, row {index + 1}
                </label>
                <SecretInput
                  id={valueId}
                  value={row.value}
                  placeholder="Value"
                  aria-invalid={valueValidation(row, row.value).state === "invalid" || undefined}
                  aria-describedby={
                    valueValidation(row, row.value).state === "neutral"
                      ? undefined
                      : `${valueId}-feedback`
                  }
                  onChange={(event) => update(row.id, { value: event.target.value })}
                />
                <FieldFeedback
                  id={`${valueId}-feedback`}
                  validation={valueValidation(row, row.value)}
                />
              </div>
            ) : (
              <TextField
                id={valueId}
                containerClassName="mcp-env-value"
                label={`${label} value, row ${index + 1}`}
                hideLabel
                type="text"
                autoComplete="off"
                value={row.value}
                placeholder="Value"
                validation={valueValidation(row, row.value)}
                onChange={(event) => update(row.id, { value: event.target.value })}
              />
            )}
            <Button
              variant="icon"
              className="mb-1 max-narrow:justify-self-end"
              aria-label={`Remove ${headers ? "HTTP header" : "environment variable"} ${rowTitle}`}
              onClick={() => onChange(rows.filter((item) => item.id !== row.id))}
            >
              <Icon name="trash" size={16} />
            </Button>
          </div>
        );
      })}
      <Button
        size="small"
        onClick={() => onChange([...rows, { id: nextRowId(rows), key: "", value: "" }])}
      >
        <Icon name="plus" size={14} /> Add {headers ? "header" : "variable"}
      </Button>
    </Fieldset>
  );
}
