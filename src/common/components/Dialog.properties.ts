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

export const dialogCloseVisible = always({
  id: "dialog-close-visible",
  title: "Dialog close button stays visible",
  rule: "An open modal dialog's close button must stay inside the dialog's horizontal bounds, and dialogs with fixed headers must keep it inside the viewport.",
  components: ["layout--dialog"],
  selector: "dialog:modal",
  check: () => {
    const dialogs = [...document.querySelectorAll<HTMLDialogElement>("dialog:modal")].filter((el) =>
      el.checkVisibility(),
    );
    const violations: { message: string; html?: string }[] = [];
    let checked = 0;
    for (const dialog of dialogs) {
      const closeButton = dialog.querySelector<HTMLButtonElement>('button[aria-label^="Close "]');
      if (!closeButton || !closeButton.checkVisibility()) continue;
      checked += 1;
      const dialogRect = dialog.getBoundingClientRect();
      const closeRect = closeButton.getBoundingClientRect();
      const dialogOverflow = getComputedStyle(dialog).overflowY;
      const fixedShell =
        dialogOverflow === "hidden" ||
        dialogOverflow === "clip" ||
        dialog.classList.contains("changelog-dialog");
      const horizontalBad =
        closeRect.left < dialogRect.left - 1 || closeRect.right > dialogRect.right + 2;
      const verticalBad =
        fixedShell &&
        (closeRect.top < dialogRect.top - 1 ||
          closeRect.top < -1 ||
          closeRect.bottom > window.innerHeight + 1);
      if (horizontalBad || verticalBad) {
        violations.push({
          message: "Dialog close button is outside the visible dialog or viewport bounds.",
          html: closeButton.outerHTML.slice(0, 200),
        });
      }
    }
    return { checked, violations };
  },
});
