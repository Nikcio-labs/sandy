import { always } from "../../test/properties/always.ts";

export const splashStatus = always(
  "The splash announces a single polite status. Its artwork and sheen are decorative.",
  ["layout--splash"],
  () => {
    for (const stage of document.querySelectorAll(".splash-stage")) {
      if (
        !stage.closest('[role="status"][aria-live="polite"]') ||
        !stage.querySelector(".splash-status")?.textContent?.trim() ||
        stage.querySelectorAll(':is(.splash-art,.splash-sheen)[aria-hidden="true"]').length !== 2
      )
        throw new Error("Invalid splash announcement.");
    }
  },
);
