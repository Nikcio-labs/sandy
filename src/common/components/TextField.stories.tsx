import type { Meta } from "@storybook/react-vite";
import { TextField } from "./TextField";
import {
  cliNameCheck,
  portCheck,
  requiredValue,
  urlCheck,
  validateWith,
  type FieldValidator,
} from "../lib/validation";
import { frame, select, specimen } from "../../test/stories/specimen";
import { field, validationStates } from "./Field.story-helpers";

export default {
  title: "Components/Inputs",
  tags: ["autodocs"],
  decorators: [frame],
} satisfies Meta;

const validators: Record<string, FieldValidator | undefined> = {
  none: undefined,
  name: validateWith(cliNameCheck),
  port: validateWith(portCheck),
  url: validateWith(urlCheck),
  required: requiredValue,
  version: validateWith((value) =>
    /^v\d+\.\d+\.\d+$/.test(value) ? null : "Use a version such as v1.2.3.",
  ),
};

export const Text = specimen(
  {
    ...field,
    label: "Sandbox name",
    value: "web-app",
    validator: "name",
    hideLabel: false,
    help: "Letters, digits, dots, underscores and hyphens.",
  },
  validationStates,
  ({ validator, ...args }, update) => (
    <TextField
      {...args}
      validate={validators[validator]}
      onChange={(event) => update({ value: event.target.value })}
    />
  ),
  { validator: select(...Object.keys(validators)) },
  {
    "Read only": { readOnly: true },
    Disabled: { disabled: true },
    Valid: { showValidation: true },
    Required: { validator: "required", value: "", showValidation: true },
    Port: { validator: "port", value: "70000", showValidation: true, label: "Port", help: "" },
    URL: {
      validator: "url",
      value: "mcp.example.com",
      showValidation: true,
      label: "Server URL",
      help: "",
    },
    Pattern: {
      validator: "version",
      value: "1.2.3",
      showValidation: true,
      label: "Version",
      help: "Start with v.",
    },
  },
);
