import { always } from "../../test/properties/always.ts";

export const headings = always({
  id: "page-heading-structure",
  title: "Page heading title and live subtitle",
  rule: "Page headers have a title and announce subtitle changes.",
  components: ["layout--page-heading"],
  selector: ".pagehead",
  check: () => {
    const headers = [...document.querySelectorAll(".pagehead")];
    const violations = headers
      .filter(
        (header) =>
          !header.querySelector("h1")?.textContent?.trim() ||
          Boolean(header.querySelector('p:not([role="status"])')),
      )
      .map((header) => ({
        message: 'Page header requires a non-empty <h1> and [role="status"] on subtitle paragraphs.',
        html: header.outerHTML.slice(0, 200),
      }));
    return { checked: headers.length, violations };
  },
});
