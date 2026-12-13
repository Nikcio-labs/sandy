/**
 * The create wizard's first step toggles saved providers for this template and
 * refreshes one source at a time. Both stay local: the saved Settings
 * configuration is never written from the wizard.
 */

import { afterAll, describe, expect, it } from "vite-plus/test";
import { act } from "react";
import type { KitOptionDto, ProviderDto } from "../domain/ipc/catalog";
import CreatePage from "../features/create/components/CreatePage";
import { installTauri, mountApp, type Mounted } from "./mount";
import { settle, waitFor } from "./wait";

const provider = (id: string, label: string, enabled: boolean): ProviderDto => ({
  id,
  label,
  kind: "github",
  repository: `team/${id}`,
  reference: "",
  enabled,
});

const localProvider = (id: string, label: string, enabled: boolean): ProviderDto => ({
  id,
  label,
  kind: "local",
  repository: `/home/team/${id}`,
  reference: "",
  enabled,
});

const agent = (providerId: string, name: string): KitOptionDto => ({
  id: `${providerId}:${name}`,
  name,
  description: "",
  source: `git+https://github.com/team/${providerId}.git#ref=abc&dir=${name}`,
  schema_version: 2,
  kind: "agent",
  provider_id: providerId,
  required_agent: null,
  reference: "v1",
  arguments: [],
});

const accessibleName = (candidate: Element) =>
  candidate.getAttribute("aria-label") ?? candidate.textContent ?? "";

const button = (label: string) =>
  [...document.querySelectorAll<HTMLButtonElement>("button")].find((candidate) =>
    accessibleName(candidate).includes(label),
  );

const checkbox = (label: string) =>
  [...document.querySelectorAll<HTMLInputElement>(".provider-toggle input")].find((candidate) =>
    candidate.closest("label")?.textContent?.includes(label),
  );

const click = async (element: HTMLElement | undefined, label: string) => {
  expect(element, `no control labelled ${label}`).toBeDefined();
  await act(async () => {
    element!.click();
    await settle(50);
  });
};

const mounted: Mounted[] = [];
afterAll(() => {
  for (const instance of mounted) instance.unmount();
});

describe("create providers step", () => {
  it("starts from the Settings toggles and disables Next when nothing is selected", async () => {
    const mock = installTauri();
    mock.handle("get_providers", () => [
      provider("alpha", "Alpha kits", true),
      provider("beta", "Beta kits", false),
    ]);
    const requests: Record<string, unknown>[] = [];
    mock.handle("discover_kits", (args) => {
      requests.push(args);
      return { kits: [agent("beta", "Beta agent")], warnings: [] };
    });
    mounted.push(mountApp(<CreatePage onClose={() => {}} />, mock));

    await waitFor(() => document.querySelector(".provider-list") !== null);
    expect(checkbox("Alpha kits")?.checked).toBe(true);
    expect(checkbox("Beta kits")?.checked).toBe(false);
    expect(button("Next")?.disabled).toBe(false);

    await click(checkbox("Alpha kits"), "Alpha kits");
    expect(button("Next")?.disabled).toBe(true);

    await click(checkbox("Beta kits"), "Beta kits");
    await click(button("Next"), "Next");
    await waitFor(() => document.body.innerText.includes("Choose an agent or workload"));

    expect(requests).toHaveLength(1);
    expect(requests[0].providers).toMatchObject([
      { id: "alpha", enabled: false },
      { id: "beta", enabled: true },
    ]);
    expect(document.body.innerText).toContain("Beta agent");
  }, 90_000);

  it("offers to trust a selected provider that is missing from trusted sources", async () => {
    const mock = installTauri();
    mock.handle("get_providers", () => [provider("alpha", "Alpha kits", true)]);
    const sources: string[] = [];
    mock.handle("trusted_sources", () => [...sources]);
    const trusted: string[] = [];
    mock.handle("trust_source", (args) => {
      trusted.push(String(args.repository));
      sources.push(
        `github.com/${String(args.repository)}`,
        `github.com/${String(args.repository)}.git`,
      );
      return "Trusted";
    });
    mounted.push(mountApp(<CreatePage onClose={() => {}} />, mock));

    await waitFor(() => document.querySelector(".provider-list") !== null);
    await waitFor(() => button("Trust provider") !== undefined);
    await click(button("Trust provider"), "Trust provider");

    await waitFor(() => button("Trust provider") === undefined);
    expect(trusted).toEqual(["team/alpha"]);
  }, 90_000);

  it("explains when the trusted providers cannot be read and retries", async () => {
    const mock = installTauri();
    mock.handle("get_providers", () => [provider("alpha", "Alpha kits", true)]);
    mock.handle("trusted_sources", () => {
      throw new Error("sbx settings get failed");
    });
    mounted.push(mountApp(<CreatePage onClose={() => {}} />, mock));

    await waitFor(() => document.querySelector(".provider-list") !== null);
    await waitFor(() =>
      Boolean(
        document
          .querySelector(".provider-trust-state")
          ?.textContent?.includes("read the trusted providers"),
      ),
    );
    expect(button("Trust provider")).toBeUndefined();
    expect(document.body.innerText).not.toContain("Checking trusted providers");

    mock.handle("trusted_sources", () => []);
    await click(button("Try again"), "Try again");
    await waitFor(() => button("Trust provider") !== undefined);
    expect(document.querySelector(".provider-trust-state")).toBeNull();
  }, 90_000);

  it("shows the trust status as pending until the list is read", async () => {
    const mock = installTauri();
    mock.handle("get_providers", () => [provider("alpha", "Alpha kits", true)]);
    mock.handle("trusted_sources", () => new Promise<string[]>(() => {}));
    mounted.push(mountApp(<CreatePage onClose={() => {}} />, mock));

    await waitFor(() => document.querySelector(".provider-list") !== null);
    await waitFor(() =>
      Boolean(
        document
          .querySelector(".provider-trust-state")
          ?.textContent?.includes("Checking trusted providers"),
      ),
    );
    expect(button("Trust provider")).toBeUndefined();
    expect(document.body.innerText).not.toContain("read the trusted providers");
  }, 90_000);

  it("offers trust when the trusted list is empty", async () => {
    const mock = installTauri();
    mock.handle("get_providers", () => [provider("alpha", "Alpha kits", true)]);
    mock.handle("trusted_sources", () => []);
    mounted.push(mountApp(<CreatePage onClose={() => {}} />, mock));

    await waitFor(() => button("Trust provider") !== undefined);
    expect(document.querySelector(".provider-trust-state")).toBeNull();
  }, 90_000);

  it("keeps the row quiet when the trusted list covers the provider", async () => {
    const mock = installTauri();
    mock.handle("get_providers", () => [provider("alpha", "Alpha kits", true)]);
    let reads = 0;
    mock.handle("trusted_sources", () => {
      reads += 1;
      return ["github.com/team/alpha", "github.com/team/alpha.git"];
    });
    mounted.push(mountApp(<CreatePage onClose={() => {}} />, mock));

    await waitFor(() => document.querySelector(".provider-list") !== null);
    await waitFor(() => reads > 0);
    await settle(100);
    expect(button("Trust provider")).toBeUndefined();
    expect(document.querySelector(".provider-trust-state")).toBeNull();
  }, 90_000);

  it("never asks a local folder provider to read or fix remote trust", async () => {
    const mock = installTauri();
    mock.handle("get_providers", () => [localProvider("alpha", "Alpha kits", true)]);
    mock.handle("trusted_sources", () => {
      throw new Error("sbx settings get failed");
    });
    mounted.push(mountApp(<CreatePage onClose={() => {}} />, mock));

    await waitFor(() => document.querySelector(".provider-list") !== null);
    await settle(100);
    expect(button("Trust provider")).toBeUndefined();
    expect(document.querySelector(".provider-trust-state")).toBeNull();
  }, 90_000);

  it("replaces only the refreshed provider's kits when Fetch fresh kits is used", async () => {
    const mock = installTauri();
    mock.handle("get_providers", () => [provider("alpha", "Alpha kits", true)]);
    const requests: Record<string, unknown>[] = [];
    mock.handle("discover_kits", (args) => {
      requests.push(args);
      return {
        kits: [agent("alpha", args.refresh ? "Fresh Alpha agent" : "Cached Alpha agent")],
        warnings: [],
      };
    });
    mounted.push(mountApp(<CreatePage onClose={() => {}} />, mock));

    await waitFor(() => document.querySelector(".provider-list") !== null);
    await click(button("Fetch fresh kits"), "Fetch fresh kits");
    await waitFor(() => requests.some((request) => request.refresh === true));
    await waitFor(() => button("Fetch fresh kits") !== undefined);
    expect(requests[0].providers).toMatchObject([{ id: "alpha", enabled: true }]);

    await click(button("Next"), "Next");
    await waitFor(() => document.body.innerText.includes("Choose an agent or workload"));
    expect(document.body.innerText).toContain("Fresh Alpha agent");
    expect(document.body.innerText).not.toContain("Cached Alpha agent");
  }, 90_000);
});
