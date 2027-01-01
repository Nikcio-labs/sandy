import { always } from "../../test/properties/always.ts";

export const visibleErrors = always({
  id: "visible-errors",
  title: "Visible errors and invalid field explanations",
  rule: "An error in the active surface must have visible, nonempty feedback. An invalid field must reference its explanation.",
  components: [
    "feedback--banner",
    "feedback--error",
    "feedback--status-strip",
    "feedback--notification",
    "inputs--text",
    "inputs--path",
    "inputs--secret",
    "inputs--text-area",
    "selection--select",
    "selection--combobox",
    "selection--checkbox",
    "selection--radio",
  ],
  selector: '[role="alert"],.inline-error,.banner.error,.status-strip.error,.setting-error,[aria-invalid="true"]',
  check: () => {
    const root =
      document.querySelector('dialog:modal,[role="dialog"][aria-modal="true"]') ?? document.body;
    const violations: { message: string; html?: string }[] = [];
    let checked = 0;
    for (const error of root.querySelectorAll(
      '[role="alert"],.inline-error,.banner.error,.status-strip.error,.setting-error',
    )) {
      if (error.closest('[hidden],[inert],dialog:not([open]),[aria-hidden="true"]')) continue;
      checked += 1;
      const rect = error.getBoundingClientRect();
      if (
        !error.textContent?.trim() ||
        !error.checkVisibility({ visibilityProperty: true }) ||
        !rect.width ||
        !rect.height
      ) {
        violations.push({
          message: "Error surface is hidden or has empty text.",
          html: error.outerHTML.slice(0, 200),
        });
        continue;
      }
      const host = error.closest(".toasts");
      if (
        error.matches(".toasts .toast.error") &&
        host &&
        getComputedStyle(host).position === "fixed" &&
        (rect.top >= innerHeight || rect.left >= innerWidth || rect.bottom <= 0 || rect.right <= 0)
      ) {
        violations.push({
          message: "Error notification is positioned outside the viewport.",
          html: error.outerHTML.slice(0, 200),
        });
      }
    }
    for (const field of root.querySelectorAll('[aria-invalid="true"]')) {
      if (!field.checkVisibility() || !field.closest(".field,.check,.combobox")) continue;
      checked += 1;
      const ids = field.getAttribute("aria-describedby")?.split(/\s+/) ?? [];
      if (!ids.some((id) => document.getElementById(id)?.matches('[role="alert"]'))) {
        violations.push({
          message: 'Invalid field does not reference a [role="alert"] explanation via aria-describedby.',
          html: field.outerHTML.slice(0, 200),
        });
      }
    }
    return { checked, violations };
  },
});
