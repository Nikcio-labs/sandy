/**
 * Settings → Secrets: registry pull credentials are labelled by their real
 * scope and type, and never offer the service-secret Set/Remove actions that
 * cannot address them.
 */

import { expect, describe, it, beforeAll, afterAll } from "vite-plus/test";
import { act } from "react";
import App from "../App";
import type { SecretListDto } from "../domain/ipc/secrets";
import { runAxe, formatViolations } from "./axe";
import { installTauri, mountApp, desktopViewport, type Mounted } from "./mount";
import { waitFor, settle } from "./wait";
import type { TauriMock } from "./tauri-mock";

let tauri: TauriMock;
let mounted: Mounted | null = null;

beforeAll(() => {
  tauri = installTauri();
  void desktopViewport();
});

afterAll(() => {
  mounted?.unmount();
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
