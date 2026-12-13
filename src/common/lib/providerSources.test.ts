import { describe, expect, it } from "vite-plus/test";
import {
  normalizeRepository,
  providerTrustStatus,
  repositoryIsValid,
  type TrustedProviderList,
} from "./providerSources";
import cases from "./providerTrustCases.json";

describe("provider trust", () => {
  it("normalizes the repository spellings Settings accepts", () => {
    expect(normalizeRepository("https://github.com/team/kits.git/")).toBe("team/kits");
    expect(repositoryIsValid("team/kits")).toBe(true);
    expect(repositoryIsValid("https://github.com/team")).toBe(false);
  });

  // The Rust launch check owns the decision; the wizard only mirrors it to
  // suggest trust. Both suites assert this table, so a change to either
  // implementation fails the other contract.
  it("agrees with the Rust launch check on every shared contract case", () => {
    for (const example of cases) {
      const list: TrustedProviderList = { status: "ready", prefixes: example.prefixes };
      const status = providerTrustStatus(example.repository, "github", list);
      expect(
        status === "trusted",
        `${example.case}: ${example.repository} against ${JSON.stringify(example.prefixes)} (${status})`,
      ).toBe(example.trusted);
    }
  });

  it("reports an unknown read instead of treating it as trusted or untrusted", () => {
    expect(providerTrustStatus("team/kits", "github", { status: "checking" })).toBe("checking");
    expect(
      providerTrustStatus("team/kits", "github", {
        status: "unreadable",
        error: "sbx settings get failed",
      }),
    ).toBe("unreadable");
  });

  it("never requires remote trust for local folders or unusable repositories", () => {
    const empty: TrustedProviderList = { status: "ready", prefixes: [] };
    expect(providerTrustStatus("/home/team/kits", "local", empty)).toBe("not-applicable");
    expect(providerTrustStatus("team", "github", empty)).toBe("not-applicable");
  });
});
