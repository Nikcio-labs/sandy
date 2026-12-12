import { useId } from "react";
import type { KitArguments, KitOption } from "../kit";
import { argumentValue } from "../kit";
import { displayText } from "../../../common/lib/displayText";

export function KitInputs({
  kits,
  values,
  onChange,
  disabled,
}: {
  kits: KitOption[];
  values: KitArguments;
  onChange: (kitId: string, argument: string, value: string) => void;
  disabled: boolean;
}) {
  const id = useId();
  const configurable = kits.filter((kit) => kit.arguments.length > 0);
  if (!configurable.length) return null;
  return (
    <div className="catalog-kit-inputs">
      <h3>Tool settings</h3>
      {configurable.map((kit, kitIndex) => (
        <fieldset className="fieldset" key={kit.id} disabled={disabled}>
          <legend className="legend">{displayText(kit.name)}</legend>
          <div className="fields">
            {kit.arguments.map((argument, argumentIndex) => {
              const inputId = `${id}-${kitIndex}-${argumentIndex}`;
              const value = argumentValue(values, kit, argument);
              return (
                <label className="field" key={argument.name} htmlFor={inputId}>
                  <span>
                    {displayText(argument.name)}{" "}
                    {argument.required ? (
                      <span className="catalog-required">(required)</span>
                    ) : (
                      <span className="help">(optional)</span>
                    )}
                  </span>
                  {argument.choices.length ? (
                    <select
                      id={inputId}
                      value={value}
                      required={argument.required}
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
                          {choice ? displayText(choice) : "Empty value"}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <input
                      id={inputId}
                      value={value}
                      required={argument.required}
                      pattern={argument.required ? ".*\\S.*" : undefined}
                      placeholder="Value"
                      aria-describedby={`${inputId}-help`}
                      onChange={(event) => onChange(kit.id, argument.name, event.target.value)}
                    />
                  )}
                  <span className="help" id={`${inputId}-help`}>
                    {displayText(argument.description)}
                    {argument.default !== null && (
                      <>
                        {" "}
                        Default:{" "}
                        <code>
                          {argument.default === "" ? "(empty)" : displayText(argument.default)}
                        </code>
                        .
                      </>
                    )}
                  </span>
                </label>
              );
            })}
          </div>
        </fieldset>
      ))}
    </div>
  );
}
