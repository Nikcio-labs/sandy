import type { Meta } from "@storybook/react-vite";
import { expect, waitFor, within } from "storybook/test";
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
  "An empty list shows a disabled placeholder instead of a selectable value.",
];

const selectSpecimen = specimen(
  {
    label: "Agent",
    value: "shell",
    help: "Choose which agent runs inside the sandbox.",
    disabled: false,
    feedback: "neutral",
    open: false,
    empty: false,
  },
  rules,
  ({ feedback, open, empty, ...args }, update, _id, isExample) => (
    <SelectField
      {...args}
      open={open ? true : undefined}
      inline={isExample || open}
      validation={validation(feedback)}
      onChange={(event) => update({ value: event.target.value })}
    >
      {!empty && (
        <>
          <option value="shell">Shell</option>
          <option value="claude-code" disabled>
            Claude Code
          </option>
          <option value="codex">Codex</option>
        </>
      )}
    </SelectField>
  ),
  { value: select("shell", "codex"), feedback },
  {
    Closed: { open: false },
    Open: { open: true },
    Empty: { label: "Version", value: "", help: "No releases available.", empty: true, open: true },
    Disabled: { disabled: true },
    Valid: { feedback: "valid" },
    Invalid: { feedback: "invalid" },
  },
);

export const Select: typeof selectSpecimen = {
  ...selectSpecimen,
  async play({ canvas, canvasElement, userEvent, args }) {
    const playground = within(canvas.getByRole("group", { name: "Playground" }));
    if (!args.disabled && !args.open) {
      const trigger = playground.getByRole("combobox");
      await userEvent.click(trigger);
      await expect(trigger).toHaveAttribute("aria-expanded", "true");
      const list = canvasElement.ownerDocument.getElementById(
        trigger.getAttribute("aria-controls") ?? "",
      );
      await waitFor(() => expect(list).toBeVisible());
      await expect(within(list!).getByRole("option", { name: "Claude Code" })).toHaveAttribute(
        "aria-disabled",
        "true",
      );
      await expect(within(list!).getByRole("option", { selected: true })).toHaveTextContent(
        args.value === "shell" ? "Shell" : "Codex",
      );
      await userEvent.keyboard("{Escape}");
      await expect(trigger).toHaveAttribute("aria-expanded", "false");
    }
    const openExample = within(canvas.getByRole("group", { name: "Open" }));
    const openList = openExample.getByRole("listbox");
    await expect(within(openList).getByRole("option", { name: "Claude Code" })).toHaveAttribute(
      "aria-disabled",
      "true",
    );
    const emptyExample = within(canvas.getByRole("group", { name: "Empty" }));
    await expect(emptyExample.getByRole("option", { name: "No options" })).toHaveAttribute(
      "aria-disabled",
      "true",
    );
  },
};
