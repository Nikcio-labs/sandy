/** Rapid double-clicks on the setup wizard's primary controls must not retarget onto the controls that replace them or launch two installer terminals. */

import { afterEach, beforeAll, describe, expect, it } from "vite-plus/test";
import { act } from "react";
import { SetupWindow } from "../features/setup";
import type { SetupStatusDto } from "../domain/ipc/sandbox";
import { setupCliMissingResponse } from "./fixtures";
import { desktopViewport, installTauri, mountApp, type Mounted } from "./mount";
import { settle, waitFor } from "./wait";

let mounted: Mounted | null = null;

beforeAll(async () => {
  await desktopViewport();
});

afterEach(() => {
  mounted?.unmount();
  mounted = null;
});

const accessibleName = (element: Element) =>
  (element.getAttribute("aria-label") ?? element.textContent ?? "").replace(/\s+/g, " ").trim();

const findButton = (name: string) =>
  [...document.querySelectorAll<HTMLButtonElement>("button")].find(
    (candidate) => accessibleName(candidate) === name,
  ) ?? null;

const headingText = () =>
  document.querySelector(".step-card h3, .setup-finish h3")?.textContent ?? "";

const clickButton = async (name: string) => {
  const button = findButton(name);
  expect(button, `button "${name}" should be present`).not.toBeNull();
  await act(async () => {
    button!.click();
  });
};

const setupMock = (initial: SetupStatusDto = setupCliMissingResponse) => {
  const status = structuredClone(initial);
  const counts = { check: 0, install: 0, login: 0, setupSsh: 0, revealMain: 0 };
  const tauri = installTauri();
  tauri.handle("check_setup", () => {
    counts.check += 1;
    return structuredClone(status);
  });
  tauri.handle("open_installer_terminal", () => {
    counts.install += 1;
    status.sbx_installed = true;
  });
  tauri.handle("login", async () => {
    counts.login += 1;
    status.signed_in = true;
    return "Signed in";
  });
  tauri.handle("setup_ssh", async () => {
    counts.setupSsh += 1;
    status.ssh_set_up = true;
    return "";
  });
  tauri.handle("reveal_main", () => {
    counts.revealMain += 1;
  });
  return { tauri, status, counts };
};

const mountWizard = async (initial?: SetupStatusDto) => {
  const mock = setupMock(initial);
  mounted = mountApp(<SetupWindow />, mock.tauri);
  await waitFor(() => headingText().length > 0);
  return mock;
};

const reachContinue = async () => {
  await clickButton("Install sbx");
  await waitFor(() => findButton("Check install") !== null);
  await clickButton("Check install");
  await waitFor(() => findButton("Continue") !== null);
};

describe("setup wizard double-click protection", () => {
  it("installs, advances, signs in, and goes back on normal single clicks", async () => {
    const { counts } = await mountWizard();
    expect(headingText()).toContain("Install the sbx CLI");

    await clickButton("Install sbx");
    expect(counts.install).toBe(1);
    await waitFor(() => findButton("Reopen install") !== null);

    await clickButton("Check install");
    await waitFor(() => findButton("Continue") !== null);
    await clickButton("Continue");
    await waitFor(() => headingText().includes("Sign in to Docker"));

    await settle(500);
    await clickButton("Back");
    await waitFor(() => headingText().includes("Install the sbx CLI"));
    expect(findButton("Continue")).not.toBeNull();

    await settle(500);
    await clickButton("Continue");
    await waitFor(() => headingText().includes("Sign in to Docker"));

    await settle(500);
    await clickButton("Sign in");
    await waitFor(() => findButton("Finish setup") !== null);
    expect(counts.login).toBe(1);
    await waitFor(() => counts.setupSsh === 1);
  }, 90_000);

  it("ignores the second click of a Continue double-click at the center (Back)", async () => {
    const { counts } = await mountWizard();
    await reachContinue();

    await clickButton("Continue");
    await waitFor(() => headingText().includes("Sign in to Docker"));

    // The center of Continue overlaps Back on the sign-in step.
    await clickButton("Back");
    await settle(250);
    expect(headingText()).toContain("Sign in to Docker");
    expect(findButton("Back")).not.toBeNull();
    expect(counts.login).toBe(0);
    expect(counts.setupSsh).toBe(0);
  }, 90_000);

  it("ignores the second click of a Continue double-click at the right edge (Sign in)", async () => {
    const { counts } = await mountWizard();
    await reachContinue();

    await clickButton("Continue");
    await waitFor(() => headingText().includes("Sign in to Docker"));

    // The right edge of Continue overlaps Sign in on the sign-in step.
    await clickButton("Sign in");
    await settle(700);
    expect(headingText()).toContain("Sign in to Docker");
    expect(findButton("Sign in")).not.toBeNull();
    expect(counts.login).toBe(0);
    expect(counts.setupSsh).toBe(0);

    // A deliberate later click still starts sign-in.
    await clickButton("Sign in");
    await waitFor(() => findButton("Finish setup") !== null);
    expect(counts.login).toBe(1);
  }, 90_000);

  it("launches the installer once on a double-click and allows a later Reopen install", async () => {
    const { counts } = await mountWizard();

    await clickButton("Install sbx");
    await waitFor(() => findButton("Reopen install") !== null);

    await clickButton("Reopen install");
    await settle(150);
    expect(counts.install).toBe(1);
    expect(headingText()).toContain("Install the sbx CLI");

    await settle(500);
    await clickButton("Reopen install");
    expect(counts.install).toBe(2);
  }, 90_000);

  it("launches the installer once while a launch is still pending", async () => {
    const { tauri } = setupMock();
    let installs = 0;
    let release: (() => void) | null = null;
    tauri.handle(
      "open_installer_terminal",
      () =>
        new Promise<void>((resolve) => {
          installs += 1;
          release = resolve;
        }),
    );
    mounted = mountApp(<SetupWindow />, tauri);
    await waitFor(() => headingText().length > 0);

    await clickButton("Install sbx");
    expect(installs).toBe(1);
    await settle(450);
    await clickButton("Install sbx");
    expect(installs).toBe(1);

    await act(async () => {
      release?.();
    });
    await waitFor(() => findButton("Reopen install") !== null);

    await clickButton("Reopen install");
    await waitFor(() => installs === 2);
  }, 90_000);

  it("does not let a Finish setup double-click activate Start using Sandy", async () => {
    const { counts } = await mountWizard();
    await reachContinue();
    await clickButton("Continue");
    await waitFor(() => headingText().includes("Sign in to Docker"));
    await settle(500);
    await clickButton("Sign in");
    await waitFor(() => findButton("Finish setup") !== null);

    await clickButton("Finish setup");
    await waitFor(() => headingText().includes("You’re all set"));
    await clickButton("Start using Sandy");
    await settle(100);
    expect(counts.revealMain).toBe(0);
    expect(headingText()).toContain("You’re all set");

    await settle(500);
    await clickButton("Start using Sandy");
    await waitFor(() => counts.revealMain === 1);
  }, 90_000);
});
