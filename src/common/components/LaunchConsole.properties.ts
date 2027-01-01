import { always } from "../../test/properties/always.ts";

export const launchLog = always({
  id: "launch-console-log",
  title: "Launch console log and status line",
  rule: "Every launch console has a named, keyboard-focusable log. A phase line is a status.",
  components: ["feedback--console"],
  selector: ".launch-console",
  check: () => {
    const consoles = [...document.querySelectorAll(".launch-console")];
    const violations = consoles
      .filter(
        (console) =>
          !console.querySelector('[role="log"][aria-label][tabindex="0"]') ||
          Boolean(console.querySelector('.statusline:not([role="status"])')),
      )
      .map((console) => ({
        message: 'Launch console requires a focusable [role="log"][aria-label][tabindex="0"] and [role="status"] phase lines.',
        html: console.outerHTML.slice(0, 200),
      }));
    return { checked: consoles.length, violations };
  },
});
