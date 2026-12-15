/**
 * Settings → Secrets: registry pull credentials are labelled by their real
 * scope and type, and never offer the service-secret Set/Remove actions that
 * cannot address them. Service secrets still re-read the list after writes and
 * ignore superseded responses.
 */

import { afterEach, beforeAll, describe, expect, it } from "vite-plus/test";
import { act } from "react";
import App from "../App";
import type { SecretListDto } from "../domain/ipc/secrets";
import Secrets from "../features/settings/components/Secrets";
import { runAxe, formatViolations } from "./axe";
import { desktopViewport, installTauri, mountApp, type Mounted } from "./mount";
import { settle, waitFor } from "./wait";
import type { TauriMock } from "./tauri-mock";

let tauri: TauriMock;
let mounted: Mounted | null = null;

beforeAll(async () => {
  tauri = installTauri();
  await desktopViewport();
});

afterEach(() => {
  mounted?.unmount();
  mounted = null;
});

// Real `sbx secret ls --json` rows: a host-only registry credential, the
// global registry credential, a service secret, and the same-named
// host-only service row the old Set path could create.
const secretsResponse: SecretListDto = {
  secrets: [
    {
      scope: "global",
      scopeKind: "global",
      type: "service",
      name: "openai",
      secret: "(stored)",
    },
    {
      scope: "host-only",
      scopeKind: "hostOnly",
      type: "registry",
      name: "ghcr.io",
      secret: "ghcr****",
    },
    {
      scope: "host-only",
      scopeKind: "hostOnly",
      type: "service",
      name: "ghcr.io",
      secret: "(stored)",
    },
    {
      scope: "global",
      scopeKind: "global",
      type: "registry",
      name: "example2.io",
      secret: "exam****",
    },
  ],
  customSecrets: [],
  shadowedServices: [],
  envOnlyCount: 0,
};

const clickButton = async (label: string) => {
  const accessibleName = (candidate: HTMLButtonElement) =>
    candidate.getAttribute("aria-label") ?? candidate.textContent ?? "";
  const button = [...document.querySelectorAll<HTMLButtonElement>("button")].find((candidate) =>
    accessibleName(candidate).includes(label),
  );
  expect(button, `no button labelled ${label}`).toBeDefined();
  await act(async () => {
    button!.click();
    await settle();
  });
};

const secretRow = (name: string, badge: string) =>
  [...document.querySelectorAll<HTMLElement>(".secret")].find(
    (row) =>
      row.querySelector("strong")?.textContent === name &&
      [...row.querySelectorAll(".badge")].some((candidate) => candidate.textContent === badge),
  );

const buttonsOf = (row: HTMLElement) =>
  [...row.querySelectorAll("button")].map((button) => button.textContent?.trim());

const button = (label: string) =>
  [...document.querySelectorAll<HTMLButtonElement>("button")].find((candidate) =>
    (candidate.getAttribute("aria-label") ?? candidate.textContent ?? "").includes(label),
  );

const click = async (element: Element | null | undefined, label: string) => {
  expect(element, `no control ${label}`).toBeDefined();
  await act(async () => {
    (element as HTMLElement).click();
    await settle(20);
  });
};

const typeValue = async (value: string) => {
  const input = [...document.querySelectorAll<HTMLInputElement>("input")].find(
    (candidate) => candidate.type === "password",
  );
  expect(input, "no secret input").toBeDefined();
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(input, value);
    input!.dispatchEvent(new Event("input", { bubbles: true }));
    await settle(20);
  });
};

const githubList = (preview: string): SecretListDto => ({
  secrets: [
    { scope: "global", scopeKind: "global", type: "service", name: "github", secret: preview },
  ],
  customSecrets: [],
  shadowedServices: [],
  envOnlyCount: 0,
});

const emptyList = (): SecretListDto => ({
  secrets: [],
  customSecrets: [],
  shadowedServices: [],
  envOnlyCount: 0,
});

describe("Settings secrets", () => {
  it("shows registry credentials read-only with their real scope", async () => {
    tauri.handle("list_secrets", () => secretsResponse);
    mounted = mountApp(<App />, tauri);
    await waitFor(() => document.querySelector(".rail button") !== null);
    await clickButton("Settings");
    await waitFor(() => document.querySelector(".settingslinks") !== null);
    await clickButton("Secrets");
    await waitFor(() => document.querySelector(".secretscope") !== null);

    const hostOnly = [...document.querySelectorAll<HTMLElement>(".secretscope")].find((group) =>
      group.querySelector("h3")?.textContent?.includes("Host only (this machine)"),
    );
    expect(hostOnly, "host-only registry scope is labelled as a host scope").toBeDefined();
    expect(hostOnly!.querySelector("h3")?.textContent).not.toContain("sandbox");

    const registryRow = secretRow("ghcr.io", "registry credential");
    expect(registryRow, "registry row is distinct from the service row").toBeDefined();
    expect(registryRow!.textContent).toContain("Registry credentials are read-only here");
    expect(registryRow!.textContent).toContain("never injected into sandboxes");
    expect(registryRow!.textContent).toContain("sbx secret set --registry");
    expect(buttonsOf(registryRow!)).toEqual([]);

    const globalRegistryRow = secretRow("example2.io", "registry credential");
    expect(globalRegistryRow).toBeDefined();
    expect(globalRegistryRow!.textContent).toContain("every new sandbox's registry login");
    expect(buttonsOf(globalRegistryRow!)).toEqual([]);

    // A service secret is still editable; a service row left in the host-only
    // registry scope is not, because that scope is not a sandbox name.
    const serviceRow = secretRow("openai", "service");
    expect(serviceRow).toBeDefined();
    expect(buttonsOf(serviceRow!)).toEqual(["Set value", "Remove"]);

    const strandedServiceRow = secretRow("ghcr.io", "service");
    expect(strandedServiceRow).toBeDefined();
    expect(buttonsOf(strandedServiceRow!)).toEqual([]);

    const violations = await runAxe("settings secrets");
    expect(violations, formatViolations(violations)).toEqual([]);
  }, 90_000);
});

describe("secrets re-read after a write", () => {
  it("shows the stored preview after a save that lands during a slow refresh", async () => {
    const mock = installTauri();
    let secrets = githubList("****1111");
    let reads = 0;
    mock.handle("list_secrets", () => {
      reads += 1;
      if (reads === 1) return structuredClone(secrets);
      const snapshot = structuredClone(secrets);
      // The pre-write manual refresh answers from its older snapshot on a cold
      // read; the post-write read is warm. The slower read must not win.
      const delay = reads === 2 ? 500 : 10;
      return new Promise((resolve) => setTimeout(() => resolve(snapshot), delay));
    });
    mock.handle("set_secret", (args) => {
      expect(`${String(args.scope)}:${String(args.name)}`).toBe("global:github");
      secrets = githubList("****2222");
      return "Stored";
    });
    mounted = mountApp(<Secrets />, mock);

    await waitFor(() => document.body.innerText.includes("****1111"));
    await click(button("Refresh"), "Refresh");
    await click(button("Set value"), "Set value");
    await typeValue("ghp_new");
    await click(button("Set secret"), "Set secret");

    await waitFor(() => document.body.innerText.includes("****2222"));
    expect(reads).toBe(3);

    // Let the slow, pre-write response land: it is superseded and ignored.
    await settle(600);
    expect(document.body.innerText).toContain("****2222");
    expect(document.body.innerText).not.toContain("****1111");
  }, 90_000);

  it("removes the row after a removal that lands during a slow refresh", async () => {
    const mock = installTauri();
    let secrets = githubList("****1111");
    let reads = 0;
    mock.handle("list_secrets", () => {
      reads += 1;
      if (reads === 1) return structuredClone(secrets);
      const snapshot = structuredClone(secrets);
      const delay = reads === 2 ? 500 : 10;
      return new Promise((resolve) => setTimeout(() => resolve(snapshot), delay));
    });
    mock.handle("remove_secret", (args) => {
      expect(`${String(args.scope)}:${String(args.name)}`).toBe("global:github");
      secrets = emptyList();
      return "Removed";
    });
    mounted = mountApp(<Secrets />, mock);

    await waitFor(() => document.body.innerText.includes("****1111"));
    await click(button("Refresh"), "Refresh");
    await click(button("Remove"), "Remove");
    await click(button("Remove secret"), "Remove secret");

    await waitFor(() => !document.body.innerText.includes("github"));
    expect(reads).toBe(3);

    // The slow pre-write response still carries the removed row; it must not
    // restore it.
    await settle(600);
    expect(document.body.innerText).not.toContain("github");
    expect(document.body.innerText).toContain("The CLI reported no stored secrets.");
  }, 90_000);

  it("reports a saved secret whose re-read failed without claiming the write failed", async () => {
    const mock = installTauri();
    let secrets = githubList("****1111");
    let reads = 0;
    mock.handle("list_secrets", () => {
      reads += 1;
      if (reads === 2) throw new Error("sbx secret ls timed out");
      return structuredClone(secrets);
    });
    mock.handle("set_secret", () => {
      secrets = githubList("****2222");
      return "Stored";
    });
    mounted = mountApp(<Secrets />, mock);

    await waitFor(() => document.body.innerText.includes("****1111"));
    await click(button("Set value"), "Set value");
    await typeValue("ghp_new");
    await click(button("Set secret"), "Set secret");

    await waitFor(() =>
      document.body.innerText.includes("Saved, but the updated list could not be read."),
    );
    // The dialog closes on a successful write; only the refreshed list is
    // missing, so the stored preview stays at its pre-write value.
    expect(document.body.innerText).not.toContain("Set ghp_new");
    expect(document.body.innerText).toContain("****1111");
    expect(document.body.innerText).not.toContain("****2222");
    expect(document.body.innerText).toContain("sbx secret ls timed out");
    expect(reads).toBe(2);

    await click(button("Refresh"), "Refresh");
    await waitFor(() => document.body.innerText.includes("****2222"));
    expect(document.body.innerText).not.toContain("Saved, but the updated list could not be read.");
  }, 90_000);
});
