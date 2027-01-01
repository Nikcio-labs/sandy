import { always } from "../../test/properties/always.ts";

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
