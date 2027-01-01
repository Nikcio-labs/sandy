import type { Meta } from "@storybook/react-vite";
import { SecretField } from "./SecretInput";
import { requiredValue } from "../lib/validation";
import { frame, specimen } from "../../test/stories/specimen";
import { field, validationStates } from "./Field.story-helpers";

export default {
  title: "Components/Inputs",
  tags: ["autodocs"],
  decorators: [frame],
} satisfies Meta;

export const Secret = specimen(
  { ...field, label: "New value", value: "synthetic-token", help: "Use synthetic values only." },
  [
    "Secret fields start masked. Revealing a draft preserves the value and input focus. Stored credentials are never displayed.",
    ...validationStates,
  ],
  (args, update) => (
    <SecretField
      {...args}
      validate={requiredValue}
      onChange={(event) => update({ value: event.target.value })}
    />
  ),
  undefined,
  {
    "Empty invalid": { value: "", showValidation: true },
    Disabled: { disabled: true },
  },
);
