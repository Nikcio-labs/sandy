import { always } from "../../test/properties/always.ts";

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
