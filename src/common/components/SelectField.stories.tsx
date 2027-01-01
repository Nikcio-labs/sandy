import type { Meta } from "@storybook/react-vite";
import { expect, within } from "storybook/test";
import { SelectField } from "./SelectField";
import { frame, select, specimen } from "../../test/stories/specimen";
import { feedback, validation, anchoredMenuPlacement } from "./Field.story-helpers";

export default {
  title: "Components/Selection",
  tags: ["autodocs"],
  decorators: [frame],
} satisfies Meta;

const rules = [
  "The trigger is a button with role=combobox and listbox semantics, opening an app-styled listbox in a portal to the nearest dialog or document.body.",
  "The visible trigger carries the label and combobox semantics; the hidden native select remains in the form for submission and change propagation but is aria-hidden, tabIndex=-1, and pointer-events none.",
  anchoredMenuPlacement,
  "An outside pointerdown closes the menu; ArrowUp/ArrowDown open it when closed and move the highlight when open; Enter/Space open or choose; Escape closes an open menu and stops propagation; Tab closes.",
  "Disabled options cannot be chosen, the highlighted option scrolls within the popup only, and validation uses the shared field styling and feedback.",
];

export const Select = specimen(
  {
    label: "Agent",
    value: "shell",
    help: "Choose which agent runs inside the sandbox.",
    disabled: false,
    feedback: "neutral",
  },
  rules,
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
  ["An empty list shows a disabled placeholder instead of a selectable value.", ...rules],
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
