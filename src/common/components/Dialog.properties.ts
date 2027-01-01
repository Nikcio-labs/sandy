import { always } from "../../test/properties/always.ts";

export const dialogFocus = always({
  id: "modal-focus-trap",
  title: "Modal focus containment",
  rule: "While a modal is open, focus cannot move to another control outside the top dialog.",
  components: ["layout--dialog", "layout--drawer"],
  selector: 'dialog:modal,[role="dialog"][aria-modal="true"]',
  check: () => {
    const modals = [
      ...document.querySelectorAll('dialog:modal,[role="dialog"][aria-modal="true"]'),
    ].filter((el) => el.checkVisibility());
    const modal = modals.reverse().find((el) => el.matches(":modal")) ?? modals[0];
    const focused = document.activeElement;
    const violations: { message: string; html?: string }[] = [];
    // Chromium can put focus on browser chrome when tabbing past the last control.
    if (modal && focused && focused !== document.body && !modal.contains(focused)) {
      violations.push({
        message: "Focus escaped outside the active modal dialog.",
        html: focused.outerHTML.slice(0, 200),
      });
    }
    return { checked: modals.length, violations };
  },
});
