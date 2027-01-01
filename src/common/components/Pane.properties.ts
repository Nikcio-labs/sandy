import { always } from "../../test/properties/always.ts";

export const paneNavigation = always({
  id: "pane-navigation",
  title: "Pane heading focus and back action",
  rule: "Pane headings accept focus and name the way back.",
  components: ["layout--pane-header", "layout--detail-pane"],
  selector: ".panehead",
  check: () => {
    const headers = [...document.querySelectorAll(".panehead")];
    const violations = headers
      .filter(
        (header) =>
          !header.querySelector('.pane-title[tabindex="-1"]') ||
          !header.querySelector('.pane-back[aria-label^="Back to "]'),
      )
      .map((header) => ({
        message: 'Pane header requires .pane-title[tabindex="-1"] and .pane-back[aria-label^="Back to "].',
        html: header.outerHTML.slice(0, 200),
      }));
    return { checked: headers.length, violations };
  },
});
