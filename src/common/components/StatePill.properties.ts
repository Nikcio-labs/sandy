import { always } from "../../test/properties/always.ts";

export const stateLabels = always({
  id: "state-pill-labels",
  title: "State and status pill label and tint parity",
  rule: "State and status pills always name the state. Running and stopped match their tint, and the dot is decorative.",
  components: ["identity--state-pill"],
  selector: '.state:has(.dot), [data-slot="status-pill"]',
  check: () => {
    const violations: { message: string; html?: string }[] = [];
    const statePills = [...document.querySelectorAll(".state:has(.dot)")];
    for (const pill of statePills) {
      const state = pill.textContent?.trim().toLowerCase();
      const kind = state === "running" || state === "stopped" ? state : "inactive";
      if (
        !state ||
        !pill.classList.contains(kind) ||
        !pill.querySelector('.dot[aria-hidden="true"]')
      ) {
        violations.push({
          message: "State pill is missing a label, matching tint class, or aria-hidden dot.",
          html: pill.outerHTML.slice(0, 200),
        });
      }
    }
    const statusPills = [
      ...document.querySelectorAll('[data-slot="status-pill"]:not(.state)'),
    ];
    for (const pill of statusPills) {
      if (
        !pill.textContent?.trim() ||
        !pill.querySelector('.dot[aria-hidden="true"]')
      ) {
        violations.push({
          message: "Status pill is missing a visible label or aria-hidden dot.",
          html: pill.outerHTML.slice(0, 200),
        });
      }
    }
    return { checked: statePills.length + statusPills.length, violations };
  },
});
