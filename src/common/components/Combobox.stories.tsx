import type { Meta } from "@storybook/react-vite";
import { expect, within } from "storybook/test";
import { Combobox as Scope } from "./Combobox";
import { frame, specimen } from "../../test/stories/specimen";
import { feedback, validation, anchoredMenuPlacement } from "./Field.story-helpers";

export default {
  title: "Components/Selection",
  tags: ["autodocs"],
  decorators: [frame],
} satisfies Meta;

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
