import { always } from "../../test/properties/always.ts";

export const launchLog = always(
  "Every launch console has a named, keyboard-focusable log. A phase line is a status.",
  ["feedback--console"],
  () => {
    for (const console of document.querySelectorAll(".launch-console")) {
      if (
        !console.querySelector('[role="log"][aria-label][tabindex="0"]') ||
        console.querySelector('.statusline:not([role="status"])')
      )
        throw new Error("Missing accessible log or phase status.");
    }
  },
);
