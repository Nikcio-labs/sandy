import type { Meta } from "@storybook/react-vite";
import { TextAreaField } from "./TextAreaField";
import { validateWith } from "../lib/validation";
import { frame, specimen } from "../../test/stories/specimen";
import { field, validationStates } from "./Field.story-helpers";

export default {
  title: "Components/Inputs",
  tags: ["autodocs"],
  decorators: [frame],
} satisfies Meta;

const json = validateWith((value) => {
  try {
    const parsed: unknown = JSON.parse(value);
    if (parsed && typeof parsed === "object") return null;
  } catch {
    return "Enter valid JSON.";
  }
  return "Enter a JSON object or array.";
});

export const TextArea = specimen(
  {
    ...field,
    label: "Kit sources (JSON)",
    value: '[\n  "github.com/example/tools"\n]',
    rows: 2,
    maxRows: 10,
    autoGrow: true,
    mono: true,
    validateJson: true,
  },
  [
    "Auto-growing fields expand up to maxRows and then scroll. Mono uses a monospace font and disables spellcheck by default.",
    ...validationStates,
  ],
  ({ validateJson, ...args }, update) => (
    <TextAreaField
      {...args}
      validate={validateJson ? json : undefined}
      onChange={(event) => update({ value: event.target.value })}
    />
  ),
  {
    rows: { control: { type: "number", min: 1 } },
    maxRows: { control: { type: "number", min: 1 }, if: { arg: "autoGrow" } },
  },
  {
    Notes: {
      autoGrow: false,
      mono: false,
      validateJson: false,
      label: "Notes",
      value: "Shared development environment",
    },
    Valid: { showValidation: true },
    "Invalid JSON": { value: '{"sandboxes": }', showValidation: true },
    Disabled: { disabled: true },
  },
);
