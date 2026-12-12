import { describe, expect, it } from "vite-plus/test";
import { isProviderTrusted, normalizeRepository, repositoryIsValid } from "./providerSources";

describe("provider trust", () => {
  it("normalizes the repository spellings Settings accepts", () => {
    expect(normalizeRepository("https://github.com/team/kits.git/")).toBe("team/kits");
    expect(repositoryIsValid("team/kits")).toBe(true);
    expect(repositoryIsValid("https://github.com/team")).toBe(false);
  });

  it("requires both spellings launch checks and respects wildcard prefixes", () => {
    expect(isProviderTrusted("team/kits", null)).toBeNull();
    expect(isProviderTrusted("team", ["github.com/team"])).toBeNull();
    expect(isProviderTrusted("team/kits", [])).toBe(false);
    expect(isProviderTrusted("team/kits", ["github.com/team/kits"])).toBe(false);
    expect(
      isProviderTrusted("team/kits", ["github.com/team/kits", "github.com/team/kits.git"]),
    ).toBe(true);
    expect(isProviderTrusted("team/kits", ["github.com/team"])).toBe(true);
    expect(isProviderTrusted("team/kits", ["*"])).toBe(true);
    expect(isProviderTrusted("team/kits", ["github.com/team/kits-evil"])).toBe(false);
  });
});
