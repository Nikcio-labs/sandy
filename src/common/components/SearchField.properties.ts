import { always } from "../../test/properties/always.ts";

export const namedSearch = always(
  "Search fields have an accessible name independent of the placeholder.",
  ["inputs--search"],
  () => {
    for (const input of document.querySelectorAll('.search input[type="search"]')) {
      if (!input.getAttribute("aria-label")?.trim()) throw new Error("Unnamed search field.");
    }
  },
);
