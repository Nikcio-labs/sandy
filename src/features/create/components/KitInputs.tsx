import { useId } from "react";
import { Badge } from "../../../common/components/Badge";
import type { KitInputState, KitOption } from "../kit";
import { kitLabel } from "../kit";
import { SelectField } from "../../../common/components/SelectField";
import { TextField } from "../../../common/components/TextField";

export function KitInputs({
  kit,
  fields,
  onChange,
  disabled,
  showValidation,
}: {
  kit: KitOption;
  fields: KitInputState["fields"];
  onChange: (kitId: string, argument: string, value: string) => void;
  disabled: boolean;
  showValidation?: boolean;
}) {
  const id = useId();
  if (!kit.arguments.length) return null;
  return (
    <fieldset className="catalog-unframed kit-inputs-list" disabled={disabled}>
      <legend className="sr-only">{kitLabel(kit)} settings</legend>
      {fields.map(({ argument, value, issue, validation }, argumentIndex) => {
        const inputId = `${id}-${argumentIndex}`;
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
        const label = (
          <span className="kit-input-label">
            <code className="kit-input-name">{argument.name}</code>
            {argument.required ? (
              <Badge variant="danger">Required</Badge>
            ) : (
              <span className="help kit-input-optional">Optional</span>
            )}
          </span>
        );
        const field = {
          id: inputId,
          containerClassName: "kit-input-field",
          label,
          value,
          required: argument.required,
          validate: () => validation,
          showValidation: issue === "missing" || showValidation,
          help,
        };
        return argument.choices.length ? (
          <SelectField
            key={argument.name}
            {...field}
            onChange={(event) => {
              const next = event.target.value;
              onChange(
                kit.id,
                argument.name,
                argument.choices.includes("") ? next : next || argument.default || "",
              );
            }}
          >
            {!argument.choices.includes("") && (
              <option value="">{argument.required ? "Choose a value" : "Use kit default"}</option>
            )}
            {argument.choices.map((choice) => (
              <option key={choice} value={choice}>
                {choice || "Empty value"}
              </option>
            ))}
          </SelectField>
        ) : (
          <TextField
            key={argument.name}
            {...field}
            placeholder={argument.default ? argument.default : "Enter value"}
            onChange={(event) => onChange(kit.id, argument.name, event.target.value)}
          />
        );
      })}
    </fieldset>
  );
}
