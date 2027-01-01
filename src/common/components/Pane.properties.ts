import { always } from "../../test/properties/always.ts";

export const paneNavigation = always(
  "Pane headings accept focus and name the way back.",
  ["layout--pane-header", "layout--detail-pane"],
  () => {
    for (const header of document.querySelectorAll(".panehead")) {
      if (
        !header.querySelector('.pane-title[tabindex="-1"]') ||
        !header.querySelector('.pane-back[aria-label^="Back to "]')
      )
        throw new Error(`Incomplete pane navigation: ${header.textContent}`);
    }
  },
);
