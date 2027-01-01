import { always } from "../../test/properties/always.ts";

export const visibleErrors = always(
  "An error in the active surface must have visible, nonempty feedback. An invalid field must reference its explanation.",
  [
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
  () => {
    const root =
      document.querySelector('dialog:modal,[role="dialog"][aria-modal="true"]') ?? document.body;
    for (const error of root.querySelectorAll(
      '[role="alert"],.inline-error,.banner.error,.status-strip.error,.setting-error',
    )) {
      if (error.closest('[hidden],[inert],dialog:not([open]),[aria-hidden="true"]')) continue;
      const rect = error.getBoundingClientRect();
      if (
        !error.textContent?.trim() ||
        !error.checkVisibility({ visibilityProperty: true }) ||
        !rect.width ||
        !rect.height
      ) {
        throw new Error(`Hidden or empty error: ${error.outerHTML.slice(0, 200)}`);
      }
      const host = error.closest(".toasts");
      if (
        error.matches(".toasts .toast.error") &&
        host &&
        getComputedStyle(host).position === "fixed" &&
        (rect.top >= innerHeight || rect.left >= innerWidth || rect.bottom <= 0 || rect.right <= 0)
      )
        throw new Error("Error notification outside the viewport.");
    }
    for (const field of root.querySelectorAll('[aria-invalid="true"]')) {
      if (!field.checkVisibility() || !field.closest(".field,.check,.combobox")) continue;
      const ids = field.getAttribute("aria-describedby")?.split(/\s+/) ?? [];
      if (!ids.some((id) => document.getElementById(id)?.matches('[role="alert"]')))
        throw new Error(`Missing validation message: ${field.outerHTML.slice(0, 200)}`);
    }
  },
);
