import { always } from "../../test/properties/always.ts";

export const stateLabels = always(
  "State pills always name the state. Running and stopped match their tint, and the dot is decorative.",
  ["identity--state-pill", "identity--sunrise"],
  () => {
    for (const pill of document.querySelectorAll(".state:has(.dot)")) {
      const state = pill.textContent?.trim().toLowerCase();
      const kind = state === "running" || state === "stopped" ? state : "inactive";
      if (
        !state ||
        !pill.classList.contains(kind) ||
        !pill.querySelector('.dot[aria-hidden="true"]')
      )
        throw new Error(`Invalid state pill: ${pill.outerHTML}`);
    }
  },
);
