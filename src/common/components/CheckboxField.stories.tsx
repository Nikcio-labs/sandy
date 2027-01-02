import type { Meta } from "@storybook/react-vite";
import { CheckboxField, RadioField } from "./CheckboxField";
import { frame, select, specimen } from "../../test/stories/specimen";
import { feedback, validation } from "./Field.story-helpers";

export default {
  title: "Components/Selection",
  tags: ["autodocs"],
  decorators: [frame],
} satisfies Meta;

export const Checkbox = specimen(
  {
    label: "Clone mode",
    help: "Keep the source folder read-only.",
    checked: true,
    disabled: false,
    feedback: "neutral",
  },
  [
    "Each checkbox toggles independently. The whole label is clickable and validation is provided by the caller.",
  ],
  ({ feedback, ...args }, update) => (
    <CheckboxField
      {...args}
      validation={validation(feedback)}
      onChange={(event) => update({ checked: event.target.checked })}
    />
  ),
  { feedback },
  {
    Unchecked: { checked: false },
    Disabled: { disabled: true },
    Valid: { feedback: "valid" },
    Invalid: { feedback: "invalid" },
  },
);

export const Radio = specimen(
  { value: "Shared", disabled: false, feedback: "neutral" },
  [
    "Radios share a group name. Selecting one clears the other, including when moving by arrow keys.",
  ],
  ({ value, disabled, feedback }, update, id) => (
    <div
      role="radiogroup"
      aria-label="Workspace access"
      className="flex flex-wrap items-start gap-x-4 gap-y-1"
    >
      {["Shared", "Read-only"].map((label, index) => (
        <RadioField
          key={label}
          name={id}
          label={label}
          disabled={disabled}
          checked={value === label}
          validation={index === 1 ? validation(feedback) : undefined}
          onChange={() => update({ value: label })}
        />
      ))}
    </div>
  ),
  { value: select("Shared", "Read-only"), feedback },
  {
    "Second selected": { value: "Read-only" },
    Disabled: { disabled: true },
    Invalid: { feedback: "invalid" },
  },
);
