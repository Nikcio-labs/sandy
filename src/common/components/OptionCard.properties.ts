import { always } from "../../test/properties/always.ts";

export const selectionState = always(
  "A choice card’s selected styling follows its checked input.",
  ["selection--choice-cards"],
  () => {
    for (const input of document.querySelectorAll<HTMLInputElement>(
      "label.option > input, label.tool-option > input",
    )) {
      if (input.checked !== input.parentElement?.classList.contains("selected"))
        throw new Error(`Selection mismatch: ${input.outerHTML}`);
    }
  },
);
