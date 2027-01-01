import { useId } from "react";
import { Badge } from "../../../common/components/Badge";
import type { KitInputState, KitOption } from "../kit";
import { kitLabel } from "../kit";
import { SelectField } from "../../../common/components/SelectField";
import { TextField } from "../../../common/components/TextField";
import { Fieldset } from "../../../common/components/ActionBar";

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
    <Fieldset framed={false} className="flex flex-col gap-2.5" disabled={disabled}>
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
          <span className="flex flex-wrap items-center gap-1.5">
            <code className="bg-transparent p-0 font-mono text-[13px] font-semibold text-ink">
              {argument.name}
            </code>
            {argument.required ? (
              <Badge variant="danger">Required</Badge>
            ) : (
              <span className="help m-0 text-[12px] font-medium text-muted">Optional</span>
            )}
          </span>
        );
        const field = {
          id: inputId,
          containerClassName:
            "kit-input-field mb-0 gap-1.5 [&>.help]:m-0 [&>.help]:text-meta [&>.help]:leading-[1.4] [&_.select-control]:px-2.5 [&_.select-control]:py-[7px] [&_input]:px-2.5 [&_input]:py-[7px] [&_input[aria-invalid=true]]:border-red [&_input[aria-invalid=true]]:bg-red-soft",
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
    </Fieldset>
  );
}
