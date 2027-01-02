import type { Meta } from "@storybook/react-vite";
import { expect, waitFor, within } from "storybook/test";
import { Combobox as Scope } from "./Combobox";
import { frame, specimen } from "../../test/stories/specimen";
import { feedback, validation, anchoredMenuPlacement } from "./Field.story-helpers";

export default {
  title: "Components/Selection",
  tags: ["autodocs"],
  decorators: [frame],
} satisfies Meta;

const comboboxSpecimen = specimen(
  {
    label: "Scope",
    value: "",
    placeholder: "global or a sandbox name",
    options: ["global", "web", "experiments"],
    emptyHint: "Type a new sandbox name.",
    disabled: false,
    feedback: "neutral",
    open: false,
  },
  [
    "The input is caller-owned: typing accepts custom text, and the caller validates the final value.",
    "Options are deduplicated before display; opening a prefilled field shows all options because filtering starts only after the user types while the popup is open.",
    "Filtering uses a case-insensitive substring match on the trimmed typed value. With no matches the hint is disabled and cannot receive the keyboard highlight.",
    "The input is role=combobox with aria-autocomplete=list linked to the option listbox, and it uses the shared field validation feedback.",
    "ArrowUp/ArrowDown open the popup when closed and move the highlight when open; pointer hover also moves the highlight.",
    "Enter chooses the highlighted match, or falls through to the surrounding form or dialog when no match exists.",
    "Escape closes the popup first and stops propagation so a second Escape reaches the dialog; an outside pointerdown closes the popup.",
    anchoredMenuPlacement,
    "Option pointerdown calls preventDefault so a mouse pick keeps the input focused; the active option scrolls inside the popup only.",
  ],
  ({ feedback, open, ...args }, update, _id, isExample) => (
    <Scope
      {...args}
      open={open ? true : undefined}
      inline={isExample || open}
      validation={validation(feedback)}
      onChange={(value) => update({ value })}
    />
  ),
  { feedback },
  {
    Closed: { open: false },
    Open: { open: true },
    "No suggestions": { options: [], value: "other", open: true },
    Disabled: { disabled: true },
    Invalid: { feedback: "invalid", value: "bad name" },
  },
);

export const Combobox: typeof comboboxSpecimen = {
  ...comboboxSpecimen,
  async play({ canvas, canvasElement, userEvent, args }) {
    const playground = within(canvas.getByRole("group", { name: "Playground" }));
    if (!args.disabled && !args.open) {
      const input = playground.getByRole("combobox");
      await userEvent.click(input);
      await expect(input).toHaveAttribute("aria-expanded", "true");
      const list = canvasElement.ownerDocument.getElementById(
        input.getAttribute("aria-controls") ?? "",
      );
      await waitFor(() => expect(list).toBeVisible());
      await userEvent.keyboard("{Escape}");
      await expect(input).toHaveAttribute("aria-expanded", "false");
    }
    const emptyExample = within(canvas.getByRole("group", { name: "No suggestions" }));
    const hint = emptyExample.getByRole("option");
    await expect(hint).toHaveAttribute("aria-disabled", "true");
    await expect(hint).toHaveAttribute("aria-selected", "false");
  },
};
