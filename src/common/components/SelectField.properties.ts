import { always } from "../../test/properties/always.ts";

export const disabledDropdown = always({
  id: "disabled-dropdown",
  title: "Disabled dropdown immutability",
  rule: "Disabled dropdowns cannot open or change value.",
  components: ["selection--select", "selection--combobox"],
  selector: '[role="combobox"]:is(:disabled,[aria-disabled="true"])',
  check: () => {
    const state = window as Window & { disabledValues?: WeakMap<Element, string> };
    const values = (state.disabledValues ??= new WeakMap());
    const violations: { message: string; html?: string }[] = [];
    let checked = 0;
    for (const field of document.querySelectorAll<HTMLInputElement | HTMLButtonElement>(
      '[role="combobox"]',
    )) {
      if (!field.matches(':disabled,[aria-disabled="true"]')) {
        values.delete(field);
        continue;
      }
      checked += 1;
      const value = field instanceof HTMLInputElement ? field.value : field.textContent;
      if (
        field.getAttribute("aria-expanded") === "true" ||
        (values.has(field) && values.get(field) !== value)
      ) {
        violations.push({
          message: "Disabled dropdown opened or changed its displayed value.",
          html: field.outerHTML.slice(0, 200),
        });
        continue;
      }
      values.set(field, value);
    }
    return { checked, violations };
  },
});
