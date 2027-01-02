import type { Meta } from "@storybook/react-vite";
import { fn } from "storybook/test";
import { PathField } from "./PathField";
import { absolutePathCheck, validateWith } from "../lib/validation";
import { frame, specimen } from "../../test/stories/specimen";
import { field, validationStates } from "./Field.story-helpers";

export default {
  title: "Components/Inputs",
  tags: ["autodocs"],
  decorators: [frame],
} satisfies Meta;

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
    ...validationStates,
  ],
  (args, update) => (
    <PathField
      {...args}
      validate={validateWith(absolutePathCheck)}
      onChange={(event) => update({ value: event.target.value })}
    />
  ),
  undefined,
  {
    Valid: { showValidation: true },
    Invalid: { value: "relative/path", showValidation: true },
    "Browse disabled": { browseDisabled: true },
    Disabled: { disabled: true, browseDisabled: true },
  },
);
