import { always } from "../../test/properties/always.ts";

export const statusSlot = always({
  id: "status-strip-slot",
  title: "Status strip reserved height and announcement",
  rule: "A status strip reserves 36 px even when empty. A message is a live status and truncated details retain the full text.",
  components: ["feedback--status-strip"],
  selector: ".status-slot",
  check: () => {
    const slots = [...document.querySelectorAll(".status-slot")];
    const violations: { message: string; html?: string }[] = [];
    for (const slot of slots) {
      const strip = slot.querySelector(".status-strip");
      const detail = strip?.querySelector(".status-detail");
      if (slot.checkVisibility() && getComputedStyle(slot).height !== "36px") {
        violations.push({
          message: `Expected status slot height of 36px, found ${getComputedStyle(slot).height}.`,
          html: slot.outerHTML.slice(0, 200),
        });
      }
      if (strip && strip.getAttribute("role") !== "status") {
        violations.push({
          message: 'Status strip must have role="status".',
          html: strip.outerHTML.slice(0, 200),
        });
      }
      if (detail && detail.getAttribute("title") !== detail.textContent) {
        violations.push({
          message: "Status detail title attribute does not match its full text.",
          html: detail.outerHTML.slice(0, 200),
        });
      }
    }
    return { checked: slots.length, violations };
  },
});
