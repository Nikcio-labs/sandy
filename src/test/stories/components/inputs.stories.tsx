import type { Meta } from "@storybook/react-vite";
import { fn } from "storybook/test";
import { PathField } from "../../../common/components/PathField";
import { SearchField } from "../../../common/components/SearchField";
import { SecretField } from "../../../common/components/SecretInput";
import { TextAreaField } from "../../../common/components/TextAreaField";
import { TextField } from "../../../common/components/TextField";
import {
  absolutePathCheck,
  cliNameCheck,
  portCheck,
  requiredValue,
  urlCheck,
  validateWith,
  type FieldValidator,
} from "../../../common/lib/validation";
import { storyRules } from "../behavior";
import { frame, select, specimen } from "./specimen";

export default {
  title: "Components/Inputs",
  tags: ["autodocs"],
  decorators: [frame],
} satisfies Meta;

const field = {
  disabled: false,
  readOnly: false,
  showValidation: false,
  help: "",
  placeholder: "",
};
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
  storyRules.validationStates,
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
    ...storyRules.validationStates,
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
    "Invalid JSON": { value: '{"sandboxes": }', showValidation: true },
  },
);

export const Path = specimen(
  {
    ...field,
    label: "Workspace folder",
    value: "/home/user/projects/web",
    browseLabel: "Browse…",
    browseDisabled: false,
    onBrowse: fn(),
  },
  [
    "Browse delegates to the host picker. The action and the field can be disabled independently.",
    ...storyRules.validationStates,
  ],
  (args, update) => (
    <PathField
      {...args}
      validate={validateWith(absolutePathCheck)}
      onChange={(event) => update({ value: event.target.value })}
    />
  ),
);

export const Secret = specimen(
  { ...field, label: "New value", value: "synthetic-token", help: "Use synthetic values only." },
  [
    "Secret fields start masked. Revealing a draft preserves the value and input focus. Stored credentials are never displayed.",
    ...storyRules.validationStates,
  ],
  (args, update) => (
    <SecretField
      {...args}
      validate={requiredValue}
      onChange={(event) => update({ value: event.target.value })}
    />
  ),
);

export const Search = specimen(
  { label: "Search sandboxes", placeholder: "Search sandboxes", wide: true, value: "" },
  [
    "Search has an explicit accessible name because the magnifier is decorative. Wide search fills the available row.",
  ],
  (args, update) => <SearchField {...args} onChange={(value) => update({ value })} />,
);
