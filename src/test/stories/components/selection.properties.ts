import { always } from "../../properties/always.ts";

export const disabledDropdown = always(
  "Disabled dropdowns cannot open or change value.",
  [
    "selection--select",
    "selection--open-select",
    "selection--empty-select",
    "selection--combobox",
    "selection--open-combobox",
    "selection--no-suggestions",
  ],
  () => {
    const state = window as Window & { disabledValues?: WeakMap<Element, string> };
    const values = (state.disabledValues ??= new WeakMap());
    for (const field of document.querySelectorAll<HTMLInputElement | HTMLButtonElement>(
      '[role="combobox"]',
    )) {
      if (!field.matches(':disabled,[aria-disabled="true"]')) {
        values.delete(field);
        continue;
      }
      const value = field instanceof HTMLInputElement ? field.value : field.textContent;
      if (
        field.getAttribute("aria-expanded") === "true" ||
        (values.has(field) && values.get(field) !== value)
      ) {
        throw new Error(`Disabled dropdown changed: ${field.outerHTML.slice(0, 200)}`);
      }
      values.set(field, value);
    }
  },
);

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

export const selectionState = always(
  "A choice card’s selected styling follows its checked input. A switch announces its on/off state.",
  ["selection--choice-cards", "selection--switch"],
  () => {
    for (const input of document.querySelectorAll<HTMLInputElement>(
      "label.option > input, label.tool-option > input",
    )) {
      if (input.checked !== input.parentElement?.classList.contains("selected"))
        throw new Error(`Selection mismatch: ${input.outerHTML}`);
    }
    if (document.querySelector('[role="switch"]:not([aria-checked="true"],[aria-checked="false"])'))
      throw new Error("Switch without a checked state.");
  },
);
