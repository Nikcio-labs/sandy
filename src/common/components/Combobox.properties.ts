import { always } from "../../test/properties/always.ts";

export const activeOption = always(
  "An expanded dropdown owns a visible listbox. The keyboard highlight must refer to an option in that list.",
  [
    "selection--combobox",
    "selection--open-combobox",
    "selection--no-suggestions",
    "selection--select",
    "selection--open-select",
    "selection--empty-select",
  ],
  () => {
    for (const field of document.querySelectorAll('[role="combobox"][aria-expanded="true"]')) {
      const list = document.getElementById(field.getAttribute("aria-controls") ?? "");
      const active = field.getAttribute("aria-activedescendant");
      const option = active ? document.getElementById(active) : null;
      if (
        !list?.matches('[role="listbox"]') ||
        !list.checkVisibility() ||
        (active && (!option?.matches('[role="option"]') || !list.contains(option)))
      )
        throw new Error(`Missing list or highlight: ${field.outerHTML.slice(0, 200)}`);
      const hint = list.querySelector(".select-empty,.comboboxempty");
      if (
        hint &&
        (option === hint || !hint.matches('[aria-disabled="true"][aria-selected="false"]'))
      )
        throw new Error("An empty hint must not be selectable.");
    }
  },
);
