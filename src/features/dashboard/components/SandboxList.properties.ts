import { expect } from "playwright/test";
import { check, query } from "../../../test/properties/support.ts";

export const search = check(
  query(" WEB ", "opencode", "projects/", "CLAUDE", "no host workspace", ""),
  async (page, edits) => {
    const search = page.getByRole("searchbox", { name: "Search sandboxes" });
    const rows = [
      ["web", "claude", "/home/user/projects/web"],
      ["experiments", "opencode"],
    ];
    for (const text of [...edits, ""]) {
      await search.fill(text);
      const expected = rows.filter((row) => row.join(" ").includes(text.trim().toLowerCase()));
      await expect(page.locator("[data-sandbox] .rowname")).toHaveText(
        expected.map(([name]) => name),
      );
      await expect(page.getByText("No matching sandboxes")).toBeVisible({
        visible: !expected.length,
      });
    }
  },
);
