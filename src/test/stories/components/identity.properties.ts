import { always } from "../../properties/always.ts";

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

export const matchingAvatars = always(
  "The same sandbox has the same avatar in the list and the inspector.",
  ["identity--avatar"],
  () => {
    const inspector = document.querySelector('[aria-label="Sandbox details"]');
    const tile = inspector?.querySelector(".avatar");
    if (!tile) return;
    for (const row of document.querySelectorAll<HTMLElement>("[data-sandbox]")) {
      const name = row.dataset.sandbox;
      if (
        name &&
        inspector?.querySelector("h2")?.textContent?.trim() === name &&
        row.querySelector(".avatar")?.outerHTML !== tile.outerHTML
      )
        throw new Error(`Inconsistent avatar for ${name}`);
    }
  },
);
