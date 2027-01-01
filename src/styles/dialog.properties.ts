import { always } from "../test/properties/always.ts";

export const dialogFocus = always(
  "While a modal is open, focus cannot move to another control outside the top dialog.",
  ["layout--detail-pane", "selection--combobox", "selection--open-combobox", "inputs--secret"],
  () => {
    const modals = [
      ...document.querySelectorAll('dialog:modal,[role="dialog"][aria-modal="true"]'),
    ].filter((el) => el.checkVisibility());
    const modal = modals.reverse().find((el) => el.matches(":modal")) ?? modals[0];
    const focused = document.activeElement;
    // Chromium can put focus on browser chrome when tabbing past the last control.
    if (modal && focused && focused !== document.body && !modal.contains(focused)) {
      throw new Error(`Focus escaped to ${focused.outerHTML.slice(0, 180)}`);
    }
  },
);
