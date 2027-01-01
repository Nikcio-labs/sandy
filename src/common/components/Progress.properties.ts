import { always } from "../../test/properties/always.ts";

export const progressRange = always({
  id: "progress-range",
  title: "Progress bar label and bounds",
  rule: "Progress is named and its value is between zero and the declared maximum.",
  components: ["feedback--progress"],
  selector: 'progress,[role="progressbar"]',
  check: () => {
    const bars = [...document.querySelectorAll('progress,[role="progressbar"]')];
    const violations = bars
      .filter((bar) => {
        const value = Number(bar.getAttribute("value") ?? bar.getAttribute("aria-valuenow"));
        const max = Number(bar.getAttribute("max") ?? bar.getAttribute("aria-valuemax") ?? 100);
        return (
          !bar.getAttribute("aria-label") ||
          !Number.isFinite(value) ||
          !Number.isFinite(max) ||
          max <= 0 ||
          value < 0 ||
          value > max
        );
      })
      .map((bar) => ({
        message: "Progress element is missing aria-label or its value is outside [0, max].",
        html: bar.outerHTML.slice(0, 200),
      }));
    return { checked: bars.length, violations };
  },
});
