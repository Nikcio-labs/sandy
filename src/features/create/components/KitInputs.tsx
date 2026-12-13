import { useId } from "react";
import type { KitArguments, KitOption } from "../kit";
import { argumentValue, kitLabel } from "../kit";
import { SelectField } from "../../../common/components/SelectField";
import { TextField } from "../../../common/components/TextField";

export interface KitInputSummary {
  name: string;
  value: string;
  customized: boolean;
  missing: boolean;
}

/**
 * Compact preview of a kit's current inputs for its collapsed card header:
 * flags missing required inputs and distinguishes overridden values from defaults.
 */
export function summarizeKitInputs(kit: KitOption, values: KitArguments): KitInputSummary[] {
  return kit.arguments.map((argument) => {
    const value = argumentValue(values, kit, argument);
    const defaultValue = argument.default ?? "";
    const missing = argument.required && !value.trim();
    return {
      name: argument.name,
      value,
      customized: value !== defaultValue,
      missing,
    };
  });
}

/** Renders the configurable inputs for a single kit inside its own card. */
export function KitInputs({
  kit,
  values,
  onChange,
  disabled,
}: {
  kit: KitOption;
  values: KitArguments;
  onChange: (kitId: string, argument: string, value: string) => void;
  disabled: boolean;
}) {
  const id = useId();
  if (!kit.arguments.length) return null;
  return (
    <fieldset className="catalog-unframed kit-inputs-list" disabled={disabled}>
      <legend className="sr-only">{kitLabel(kit)} settings</legend>
      {kit.arguments.map((argument, argumentIndex) => {
        const inputId = `${id}-${argumentIndex}`;
        const value = argumentValue(values, kit, argument);
        const invalid = argument.required && !value.trim();
        const validation = invalid
          ? { state: "invalid" as const, message: "Enter a value for this required setting." }
          : undefined;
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
                onChange={(event) =>
                  onChange(
                    kit.id,
                    argument.name,
                    argument.choices.includes("")
                      ? event.target.value
                      : event.target.value || argument.default || "",
                  )
                }
                help={
                  <>
                    {argument.description}
                    {argument.default !== null && (
                      <>
                        {argument.description ? " · " : ""}
                        Default:{" "}
                        <code>{argument.default === "" ? "(empty)" : argument.default}</code>
                      </>
                    )}
                  </>
                }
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
                pattern={argument.required ? ".*\\S.*" : undefined}
                validation={validation}
                placeholder={argument.default ? argument.default : "Enter value"}
                onChange={(event) => onChange(kit.id, argument.name, event.target.value)}
                help={
                  <>
                    {argument.description}
                    {argument.default !== null && (
                      <>
                        {argument.description ? " · " : ""}
                        Default:{" "}
                        <code>{argument.default === "" ? "(empty)" : argument.default}</code>
                      </>
                    )}
                  </>
                }
              />
            )}
          </div>
        );
      })}
    </fieldset>
  );
}
