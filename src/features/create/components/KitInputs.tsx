import { useId } from "react";
import type { KitArguments, KitOption } from "../kit";
import { argumentIssue, argumentValidation, argumentValue, kitLabel } from "../kit";
import { SelectField } from "../../../common/components/SelectField";
import { TextField } from "../../../common/components/TextField";
import { invalid } from "../../../common/lib/validation";

export interface KitInputSummary {
  name: string;
  value: string;
  customized: boolean;
  missing: boolean;
  invalid: boolean;
}

/**
 * Compact preview of a kit's current inputs for its collapsed card header:
 * flags missing or invalid inputs and distinguishes overridden values from
 * defaults.
 */
export function summarizeKitInputs(kit: KitOption, values: KitArguments): KitInputSummary[] {
  return kit.arguments.map((argument) => {
    const value = argumentValue(values, kit, argument);
    const defaultValue = argument.default ?? "";
    const issue = argumentIssue(argument, value);
    return {
      name: argument.name,
      value,
      customized: value !== defaultValue,
      missing: issue === "missing",
      invalid: issue === "invalid",
    };
  });
}

/** Renders the configurable inputs for a single kit inside its own card. */
export function KitInputs({
  kit,
  values,
  onChange,
  disabled,
  showValidation,
}: {
  kit: KitOption;
  values: KitArguments;
  onChange: (kitId: string, argument: string, value: string) => void;
  disabled: boolean;
  showValidation?: boolean;
}) {
  const id = useId();
  if (!kit.arguments.length) return null;
  return (
    <fieldset className="catalog-unframed kit-inputs-list" disabled={disabled}>
      <legend className="sr-only">{kitLabel(kit)} settings</legend>
      {kit.arguments.map((argument, argumentIndex) => {
        const inputId = `${id}-${argumentIndex}`;
        const value = argumentValue(values, kit, argument);
        const issue = argumentIssue(argument, value);
        // A missing required value is a blocking state before any edit, so it
        // shows immediately; a value that only fails the kit's pattern waits
        // for an edit or a submit attempt like other live validation.
        const validation =
          issue === "missing"
            ? invalid("Enter a value for this required setting.")
            : undefined;
        const help = (
          <>
            {argument.description}
            {argument.default !== null && (
              <>
                {argument.description ? " · " : ""}
                Default:{" "}
                <code>{argument.default === "" ? "(empty)" : argument.default}</code>
              </>
            )}
            {argument.pattern && (
              <>
                {argument.description || argument.default !== null ? " · " : ""}
                Pattern: <code>{argument.pattern}</code>
              </>
            )}
          </>
        );
        return (
          <div className="field kit-input-field" key={argument.name}>
            <label htmlFor={inputId} className="kit-input-label">
              <code className="kit-input-name">{argument.name}</code>
              {argument.required ? (
                <span className="badge danger">Required</span>
              ) : (
                <span className="help kit-input-optional">Optional</span>
              )}
            </label>
            {argument.choices.length ? (
              <SelectField
                id={inputId}
                value={value}
                required={argument.required}
                validation={validation}
                showValidation={showValidation}
                onChange={(event) =>
                  onChange(
                    kit.id,
                    argument.name,
                    argument.choices.includes("")
                      ? event.target.value
                      : event.target.value || argument.default || "",
                  )
                }
                help={help}
              >
                {!argument.choices.includes("") && (
                  <option value="">
                    {argument.required ? "Choose a value" : "Use kit default"}
                  </option>
                )}
                {argument.choices.map((choice) => (
                  <option key={choice} value={choice}>
                    {choice || "Empty value"}
                  </option>
                ))}
              </SelectField>
            ) : (
              <TextField
                id={inputId}
                value={value}
                required={argument.required}
                validation={validation}
                validate={(next) => argumentValidation(argument, next)}
                showValidation={showValidation}
                placeholder={argument.default ? argument.default : "Enter value"}
                onChange={(event) => onChange(kit.id, argument.name, event.target.value)}
                help={help}
              />
            )}
          </div>
        );
      })}
    </fieldset>
  );
}
