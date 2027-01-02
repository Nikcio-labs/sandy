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

export const dialogContract = always({
  id: "dialog-contract",
  title: "Consistent modal dialog sizing and dismissal",
  rule: "Every open modal dialog must use the shared Dialog component with backdrop dismissal enabled, a standard width (at most 720px and within the viewport), an accessible name, and a visible close button.",
  components: ["layout--dialog"],
  selector: "dialog:modal",
  check: () => {
    const dialogs = [...document.querySelectorAll<HTMLDialogElement>("dialog:modal")].filter((el) =>
      el.checkVisibility(),
    );
    const violations: { message: string; html?: string }[] = [];
    for (const dialog of dialogs) {
      const rect = dialog.getBoundingClientRect();
      const html = dialog.outerHTML.slice(0, 200);
      if (dialog.dataset.slot !== "dialog") {
        violations.push({ message: "Open modal dialog is not rendered via Dialog.", html });
      }
      if (dialog.dataset.backdropClose !== "true") {
        violations.push({ message: "Open modal dialog has backdrop dismissal disabled.", html });
      }
      if (rect.width > 720) {
        violations.push({
          message: `Open modal dialog is too wide (${Math.round(rect.width)}px > 720px).`,
          html,
        });
      }
      if (rect.width > window.innerWidth - 16) {
        violations.push({
          message: `Open modal dialog overflows viewport margin (${Math.round(rect.width)}px in ${window.innerWidth}px).`,
          html,
        });
      }
      if (rect.width < Math.min(280, window.innerWidth - 24)) {
        violations.push({
          message: `Open modal dialog is narrower than expected (${Math.round(rect.width)}px).`,
          html,
        });
      }
      const ariaLabel = dialog.getAttribute("aria-label")?.trim();
      const labelledBy = dialog.getAttribute("aria-labelledby")?.trim();
      const labelText = labelledBy
        ? labelledBy
            .split(/\s+/)
            .map((id) => document.getElementById(id)?.textContent?.trim() ?? "")
            .join(" ")
            .trim()
        : "";
      if (!ariaLabel && !labelText) {
        violations.push({ message: "Open modal dialog has no accessible name.", html });
      }
      const closeButton = dialog.querySelector<HTMLButtonElement>("[data-dialog-close]");
      if (!closeButton || !closeButton.checkVisibility()) {
        violations.push({ message: "Open modal dialog is missing a visible close button.", html });
      }
    }
    return { checked: dialogs.length, violations };
  },
});
