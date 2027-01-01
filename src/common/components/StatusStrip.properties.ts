import { always } from "../../test/properties/always.ts";

export const statusSlot = always(
  "A status strip reserves 36 px even when empty. A message is a live status and truncated details retain the full text.",
  ["feedback--status-strip"],
  () => {
    for (const slot of document.querySelectorAll(".status-slot")) {
      const strip = slot.querySelector(".status-strip");
      const detail = strip?.querySelector(".status-detail");
      if (slot.checkVisibility() && getComputedStyle(slot).height !== "36px")
        throw new Error(`Status slot height: ${getComputedStyle(slot).height}`);
      if (strip && strip.getAttribute("role") !== "status")
        throw new Error("Unannounced status strip.");
      if (detail && detail.getAttribute("title") !== detail.textContent)
        throw new Error("Incomplete status detail.");
    }
  },
);
