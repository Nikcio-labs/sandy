import { always } from "../../test/properties/always.ts";

export const headings = always(
  "Page headers have a title and announce subtitle changes.",
  ["layout--page-heading"],
  () => {
    for (const header of document.querySelectorAll(".pagehead")) {
      if (
        !header.querySelector("h1")?.textContent?.trim() ||
        header.querySelector('p:not([role="status"])')
      )
        throw new Error(`Invalid page header: ${header.textContent}`);
    }
  },
);
