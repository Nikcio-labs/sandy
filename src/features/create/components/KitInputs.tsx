import { useId } from "react";
import type { KitArguments, KitOption } from "../kit";
import { argumentValue, kitLabel } from "../kit";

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
        return (
          <label className="field kit-input-field" key={argument.name} htmlFor={inputId}>
            <span className="kit-input-label">
              <code className="kit-input-name">{argument.name}</code>
              {argument.required ? (
                <span className="badge danger">Required</span>
              ) : (
                <span className="help kit-input-optional">Optional</span>
              )}
            </span>
            {argument.choices.length ? (
              <select
                id={inputId}
                value={value}
                required={argument.required}
                aria-invalid={invalid || undefined}
                aria-describedby={`${inputId}-help`}
                onChange={(event) =>
                  onChange(
                    kit.id,
                    argument.name,
                    argument.choices.includes("")
                      ? event.target.value
                      : event.target.value || argument.default || "",
                  )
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
              </select>
            ) : (
              <input
                id={inputId}
                value={value}
                required={argument.required}
                pattern={argument.required ? ".*\\S.*" : undefined}
                aria-invalid={invalid || undefined}
                placeholder={argument.default ? argument.default : "Enter value"}
                aria-describedby={`${inputId}-help`}
                onChange={(event) => onChange(kit.id, argument.name, event.target.value)}
              />
            )}
            <span className="help" id={`${inputId}-help`}>
              {argument.description}
              {argument.default !== null && (
                <>
                  {argument.description ? " · " : ""}
                  Default: <code>{argument.default === "" ? "(empty)" : argument.default}</code>
                </>
              )}
            </span>
          </label>
        );
      })}
    </fieldset>
  );
}
