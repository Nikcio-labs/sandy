import { always } from "../../test/properties/always.ts";

export const launchLog = always({
  id: "launch-console-log",
  title: "Launch console log and status line",
  rule: "Every launch console has a named, keyboard-focusable log, announces phase lines as statuses, and stays above sibling action bars.",
  components: ["feedback--console"],
  selector: ".launch-console",
  check: () => {
    const consoles = [...document.querySelectorAll(".launch-console")];
    const violations: { message: string; html?: string }[] = [];
    for (const consoleEl of consoles) {
      if (
        !consoleEl.querySelector('[role="log"][aria-label][tabindex="0"]') ||
        Boolean(consoleEl.querySelector('.statusline:not([role="status"])'))
      ) {
        violations.push({
          message: 'Launch console requires a focusable [role="log"][aria-label][tabindex="0"] and [role="status"] phase lines.',
          html: consoleEl.outerHTML.slice(0, 200),
        });
      }
      const host = consoleEl.closest(".panecontent, section");
      const actionBar = host?.querySelector<HTMLElement>(":scope > .actionbar, :scope .actionbar");
      if (
        consoleEl.checkVisibility() &&
        actionBar?.checkVisibility() &&
        !consoleEl.contains(actionBar)
      ) {
        const consoleRect = consoleEl.getBoundingClientRect();
        const barRect = actionBar.getBoundingClientRect();
        if (barRect.top >= consoleRect.top && consoleRect.bottom > barRect.top + 1) {
          violations.push({
            message: `Launch console overlaps action bar (${Math.round(consoleRect.bottom)}px > ${Math.round(barRect.top)}px).`,
            html: consoleEl.outerHTML.slice(0, 200),
          });
        }
      }
    }
    return { checked: consoles.length, violations };
  },
});
