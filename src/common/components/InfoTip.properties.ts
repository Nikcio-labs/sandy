import { always } from "../../test/properties/always.ts";

export const accessibleTips = always(
  "Information tips have a named keyboard target. Their visual popup does not repeat the announcement.",
  ["feedback--information-tip", "selection--choice-cards"],
  () => {
    for (const tip of document.querySelectorAll(".infotip-trigger")) {
      if (!tip.matches('[role="img"][tabindex="0"]') || !tip.getAttribute("aria-label")?.trim())
        throw new Error("Inaccessible information tip.");
    }
    if (document.querySelector('.infotip-bubble:not([aria-hidden="true"])'))
      throw new Error("Duplicate tip announcement.");
  },
);
