import { always } from "../../test/properties/always.ts";

export const namedSearch = always({
  id: "search-accessible-name",
  title: "Search input accessible name",
  rule: "Search fields have an accessible name independent of the placeholder.",
  components: ["inputs--search"],
  selector: '.search input[type="search"]',
  check: () => {
    const inputs = [...document.querySelectorAll('.search input[type="search"]')];
    const violations = inputs
      .filter((input) => !input.getAttribute("aria-label")?.trim())
      .map((input) => ({
        message: "Search input is missing a non-empty aria-label.",
        html: input.outerHTML.slice(0, 200),
      }));
    return { checked: inputs.length, violations };
  },
});
