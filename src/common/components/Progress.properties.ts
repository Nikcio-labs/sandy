import { always } from "../../test/properties/always.ts";

export const progressRange = always(
  "Progress is named and its value is between zero and the declared maximum.",
  ["feedback--progress"],
  () => {
    for (const bar of document.querySelectorAll('progress,[role="progressbar"]')) {
      const value = Number(bar.getAttribute("value") ?? bar.getAttribute("aria-valuenow"));
      const max = Number(bar.getAttribute("max") ?? bar.getAttribute("aria-valuemax") ?? 100);
      if (
        !bar.getAttribute("aria-label") ||
        !Number.isFinite(value) ||
        !Number.isFinite(max) ||
        max <= 0 ||
        value < 0 ||
        value > max
      )
        throw new Error(`Invalid progress: ${bar.outerHTML}`);
    }
  },
);
