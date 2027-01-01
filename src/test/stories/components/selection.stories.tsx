import type { Meta } from "@storybook/react-vite";
import { expect, within } from "storybook/test";
import { CheckboxField, RadioField } from "../../../common/components/CheckboxField";
import { Combobox as Scope } from "../../../common/components/Combobox";
import { OptionCard } from "../../../common/components/OptionCard";
import InfoTip from "../../../common/components/InfoTip";
import { SelectField } from "../../../common/components/SelectField";
import { SwitchField } from "../../../common/components/SwitchField";
import { invalid, valid } from "../../../common/lib/validation";
import { storyRules } from "../behavior";
import { frame, select, specimen } from "./specimen";

export default {
  title: "Components/Selection",
  tags: ["autodocs"],
  decorators: [frame],
} satisfies Meta;

const feedback = select("neutral", "invalid", "valid");
function validation(state: string) {
  if (state === "invalid") return invalid("Choose a valid option.");
  if (state === "valid") return valid("Selection accepted.");
}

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
);

export const Radio = specimen(
  { value: "Shared", disabled: false, feedback: "neutral" },
  [
    "Radios share a group name. Selecting one clears the other, including when moving by arrow keys.",
  ],
  ({ value, disabled, feedback }, update) => (
    <div role="radiogroup" aria-label="Workspace access">
      {["Shared", "Read-only"].map((label, index) => (
        <RadioField
          key={label}
          name="access"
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
);

export const Switch = specimen(
  { label: "Enabled", checked: true, disabled: false },
  ["The switch is a button with role=switch. Its aria-checked value follows the visible thumb."],
  (args, update) => <SwitchField {...args} onChange={(checked) => update({ checked })} />,
);

export const ChoiceCards = specimen(
  {
    variant: "option" as "option" | "tool",
    type: "radio" as "radio" | "checkbox",
    first: true,
    second: false,
    disabled: false,
    description: "Choose which tools to install.",
    customBody: false,
    trailing: false,
  },
  storyRules.choiceCards,
  ({ variant, type, first, second, disabled, description, customBody, trailing }, update) => {
    const radio = type === "radio";
    return (
      <div
        className={`options ${variant === "tool" ? "choice-tool-options" : ""}`}
        role="group"
        aria-label="Tools"
      >
        <OptionCard
          variant={variant}
          type={type}
          name="tools"
          title="Node.js / PNPM"
          description={description}
          trailing={
            trailing && <InfoTip label="Includes the Node.js runtime and PNPM package manager." />
          }
          checked={first}
          disabled={disabled}
          onChange={(checked) => update({ first: checked, ...(radio ? { second: false } : {}) })}
        >
          {customBody ? (
            <span className="option-body">
              <strong>Node.js / PNPM</strong> <span className="badge accent">Recommended</span>
            </span>
          ) : null}
        </OptionCard>
        <OptionCard
          variant={variant}
          type={type}
          name="tools"
          title="Rust / cargo"
          checked={radio ? !first : second}
          disabled={disabled}
          onChange={(checked) => update(radio ? { first: !checked } : { second: checked })}
        />
      </div>
    );
  },
  {
    variant: select("option", "tool"),
    type: select("radio", "checkbox"),
    second: { if: { arg: "type", eq: "checkbox" } },
    description: { if: { arg: "customBody", truthy: false } },
  },
  {
    "Tool cards": { variant: "tool", type: "checkbox" },
    "Custom content": { customBody: true, trailing: true },
    Disabled: { disabled: true },
  },
);

export const Select = specimen(
  {
    label: "Agent",
    value: "shell",
    help: "Choose which agent runs inside the sandbox.",
    disabled: false,
    feedback: "neutral",
  },
  storyRules.openSelect,
  ({ feedback, ...args }, update) => (
    <SelectField
      {...args}
      validation={validation(feedback)}
      onChange={(event) => update({ value: event.target.value })}
    >
      <option value="shell">Shell</option>
      <option value="claude-code" disabled>
        Claude Code
      </option>
      <option value="codex">Codex</option>
    </SelectField>
  ),
  { value: select("shell", "codex"), feedback },
);

export const OpenSelect: typeof Select = {
  ...Select,
  parameters: {
    ...Select.parameters,
    docs: {
      description: { story: "An open select shows the current selection and disabled options." },
      story: { inline: false, height: "365px" },
    },
  },
  async play({ canvas, canvasElement, userEvent, args }) {
    if (args.disabled) return;
    await userEvent.click(canvas.getByRole("combobox"));
    const list = await within(canvasElement.ownerDocument.body).findByRole("listbox");
    await expect(within(list).getByRole("option", { name: "Claude Code" })).toHaveAttribute(
      "aria-disabled",
      "true",
    );
    await expect(within(list).getByRole("option", { selected: true })).toHaveTextContent(
      args.value === "shell" ? "Shell" : "Codex",
    );
  },
};

const empty = specimen(
  { label: "Version", help: "No releases available.", disabled: false },
  [
    "An empty list shows a disabled placeholder instead of a selectable value.",
    ...storyRules.openSelect,
  ],
  (args) => <SelectField {...args} />,
);
export const EmptySelect: typeof empty = {
  ...empty,
  parameters: {
    ...empty.parameters,
    docs: {
      description: { story: "The empty placeholder cannot be selected." },
      story: { inline: false, height: "300px" },
    },
  },
  async play({ canvas, canvasElement, userEvent, args }) {
    if (args.disabled) return;
    await userEvent.click(canvas.getByRole("combobox"));
    await expect(
      await within(canvasElement.ownerDocument.body).findByRole("option", { name: "No options" }),
    ).toHaveAttribute("aria-disabled", "true");
  },
};

export const Combobox = specimen(
  {
    label: "Scope",
    value: "",
    placeholder: "global or a sandbox name",
    options: ["global", "web", "experiments"],
    emptyHint: "Type a new sandbox name.",
    disabled: false,
    feedback: "neutral",
  },
  [...storyRules.comboboxClosed, ...storyRules.comboboxOpen],
  ({ feedback, ...args }, update) => (
    <Scope {...args} validation={validation(feedback)} onChange={(value) => update({ value })} />
  ),
  { feedback },
);

export const OpenCombobox: typeof Combobox = {
  ...Combobox,
  parameters: {
    ...Combobox.parameters,
    docs: {
      description: {
        story: "Opening the field shows all available suggestions until the first edit.",
      },
      story: { inline: false, height: "365px" },
    },
  },
  async play({ canvas, canvasElement, userEvent, args }) {
    if (args.disabled) return;
    const input = canvas.getByRole("combobox");
    await userEvent.click(input);
    await expect(input).toHaveAttribute("aria-expanded", "true");
    await expect(
      await within(canvasElement.ownerDocument.body).findByRole("listbox"),
    ).toBeVisible();
  },
};

export const NoSuggestions: typeof Combobox = {
  ...Combobox,
  parameters: {
    ...Combobox.parameters,
    docs: {
      description: { story: "A custom value remains editable when there are no suggestions." },
      story: { inline: false, height: "300px" },
    },
  },
  args: { ...Combobox.args, options: [], value: "other" },
  async play({ canvas, canvasElement, userEvent, args }) {
    if (args.disabled || args.options.length) return;
    const scope = canvas.getByRole("combobox");
    await userEvent.click(scope);
    const hint = await within(canvasElement.ownerDocument.body).findByRole("option");
    await expect(hint).toHaveAttribute("aria-disabled", "true");
    await userEvent.keyboard("{ArrowDown}{Enter}");
    await expect(scope).toHaveValue(args.value);
    await expect(scope).not.toHaveAttribute("aria-activedescendant");
  },
};
