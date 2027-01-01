import { always } from "../../properties/always.ts";

export const secretVisibility = always(
  "A masked secret offers Show value. An exposed draft offers Hide value. Disabling the input also disables reveal.",
  ["inputs--secret"],
  () => {
    for (const input of document.querySelectorAll<HTMLInputElement>(".secret-input input")) {
      const toggle = input.parentElement?.querySelector<HTMLButtonElement>(".secret-toggle");
      const shown = input.type === "text";
      if (
        toggle?.getAttribute("aria-label") !== (shown ? "Hide value" : "Show value") ||
        toggle.getAttribute("aria-pressed") !== String(shown) ||
        input.disabled !== toggle.disabled
      )
        throw new Error("Secret visibility control disagrees with its field.");
    }
  },
);

export const namedSearch = always(
  "Search fields have an accessible name independent of the placeholder.",
  ["inputs--search"],
  () => {
    for (const input of document.querySelectorAll('.search input[type="search"]')) {
      if (!input.getAttribute("aria-label")?.trim()) throw new Error("Unnamed search field.");
    }
  },
);
