import { always } from "../../test/properties/always.ts";

export const matchingAvatars = always({
  id: "avatar-consistency",
  title: "Consistent sandbox avatars",
  rule: "Every avatar renders a decorative glyph, and the same sandbox shows the same avatar in the list and the inspector.",
  components: ["identity--avatar"],
  selector: '.avatar[data-slot="avatar"]',
  check: () => {
    const violations: { message: string; html?: string }[] = [];
    const tiles = [...document.querySelectorAll('.avatar[data-slot="avatar"]')];
    for (const tile of tiles) {
      if (!tile.querySelector("svg")) {
        violations.push({
          message: "Avatar is missing its icon glyph.",
          html: tile.outerHTML.slice(0, 200),
        });
      }
    }
    const inspector = document.querySelector('[aria-label="Sandbox details"]');
    const tile = inspector?.querySelector(".avatar");
    if (tile) {
      for (const row of document.querySelectorAll<HTMLElement>("[data-sandbox]")) {
        const name = row.dataset.sandbox;
        if (
          name &&
          inspector?.querySelector("h2")?.textContent?.trim() === name &&
          row.querySelector(".avatar")?.outerHTML !== tile.outerHTML
        ) {
          violations.push({
            message: `Inconsistent avatar between list row and inspector for ${name}.`,
            html: tile.outerHTML.slice(0, 200),
          });
        }
      }
    }
    return { checked: tiles.length, violations };
  },
});
