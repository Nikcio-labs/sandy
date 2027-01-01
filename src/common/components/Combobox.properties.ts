import { always } from "../../test/properties/always.ts";

export const activeOption = always({
  id: "dropdown-active-option",
  title: "Expanded dropdown listbox and highlight",
  rule: "An expanded dropdown owns a visible listbox. The keyboard highlight must refer to an option in that list.",
  components: ["selection--combobox", "selection--select"],
  selector: '[role="combobox"][aria-expanded="true"]',
  check: () => {
    const fields = [...document.querySelectorAll('[role="combobox"][aria-expanded="true"]')];
    const violations: { message: string; html?: string }[] = [];
    for (const field of fields) {
      const list = document.getElementById(field.getAttribute("aria-controls") ?? "");
      const active = field.getAttribute("aria-activedescendant");
      const option = active ? document.getElementById(active) : null;
      if (
        !list?.matches('[role="listbox"]') ||
        !list.checkVisibility() ||
        (active && (!option?.matches('[role="option"]') || !list.contains(option)))
      ) {
        violations.push({
          message: "Expanded combobox is missing a visible listbox or valid active option.",
          html: field.outerHTML.slice(0, 200),
        });
        continue;
      }
      const hint = list.querySelector(".select-empty,.comboboxempty");
      if (
        hint &&
        (option === hint || !hint.matches('[aria-disabled="true"][aria-selected="false"]'))
      ) {
        violations.push({
          message: "Empty-state hint inside listbox must not be selectable.",
          html: hint.outerHTML.slice(0, 200),
        });
      }
    }
    return { checked: fields.length, violations };
  },
});
