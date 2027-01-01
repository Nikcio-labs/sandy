import { always } from "../../test/properties/always.ts";

export const stateLabels = always({
  id: "state-pill-labels",
  title: "State pill label and tint parity",
  rule: "State pills always name the state. Running and stopped match their tint, and the dot is decorative.",
  components: ["identity--state-pill"],
  selector: ".state:has(.dot)",
  check: () => {
    const pills = [...document.querySelectorAll(".state:has(.dot)")];
    const violations = pills
      .filter((pill) => {
        const state = pill.textContent?.trim().toLowerCase();
        const kind = state === "running" || state === "stopped" ? state : "inactive";
        return (
          !state ||
          !pill.classList.contains(kind) ||
          !pill.querySelector('.dot[aria-hidden="true"]')
        );
      })
      .map((pill) => ({
        message: "State pill is missing a label, matching tint class, or aria-hidden dot.",
        html: pill.outerHTML.slice(0, 200),
      }));
    return { checked: pills.length, violations };
  },
});
