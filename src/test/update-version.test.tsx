/**
 * The installed version is metadata, not a status chip: it sits beside the
 * Updates heading as plain text so it reads as context for the update state.
 */

import { describe, expect, it } from "vite-plus/test";
import { Updates } from "../features/updates";
import { installTauri, mountApp } from "./mount";
import { waitFor } from "./wait";

describe("Updates card version", () => {
  it("shows the running version as quiet text instead of a badge", async () => {
    const mounted = mountApp(<Updates />, installTauri());
    try {
      await waitFor(() => document.querySelector(".update-version") !== null);
      const label = document.querySelector(".update-version")!;
      expect(label.textContent).toBe("You’re running Sandy 0.1.0.");
      expect(label.tagName).toBe("P");
      expect(label.classList.contains("badge")).toBe(false);
      expect(document.querySelector(".update-card .sectionhead .badge")).toBeNull();
    } finally {
      mounted.unmount();
    }
  }, 90_000);
});
