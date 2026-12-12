/**
 * The sign-in verdict is tri-state. A confirmed sign-out (false) owns the
 * setup window; an unavailable check (null) must not look like a sign-out,
 * hide the CLI's explanation, or keep the main window off screen.
 */

import { expect, it, afterEach } from "vite-plus/test";
import { act } from "react";
import App from "../App";
import { SetupWindow } from "../features/setup";
import type { SetupStatusDto } from "../domain/ipc/sandbox";
import { installTauri, mountApp, type Mounted } from "./mount";
import { settle, waitFor } from "./wait";
import {
  setupCliMissingResponse,
  setupCompleteResponse,
  setupLoginPendingResponse,
  setupUnavailableAuthResponse,
} from "./fixtures";

let mounted: Mounted | null = null;

afterEach(() => {
  mounted?.unmount();
  mounted = null;
});

const pageText = () => document.body.textContent ?? "";
const stepHeading = () => document.querySelector(".step-card h3")?.textContent ?? null;
const stepButtons = () => [...document.querySelectorAll<HTMLButtonElement>(".step-card button")];
const buttonWithText = (text: string) =>
  stepButtons().find((button) => button.textContent?.includes(text));

async function mountSetupWindow(status: SetupStatusDto, onReveal: () => void) {
  const tauri = installTauri();
  tauri.handle("check_setup", () => structuredClone(status));
  tauri.handle("reveal_main", onReveal);
  mounted = mountApp(<SetupWindow />, tauri);
}

it("shows the sign-in step for a confirmed sign-out", async () => {
  let revealed = false;
  await mountSetupWindow(setupLoginPendingResponse, () => {
    revealed = true;
  });

  await waitFor(() => stepHeading() === "Sign in to Docker");
  expect(buttonWithText("Sign in")).toBeDefined();
  expect(pageText()).not.toContain("Couldn’t check your Docker sign-in");
  expect(revealed).toBe(false);
});

it("hands off with no wizard when setup is confirmed complete", async () => {
  let revealed = false;
  await mountSetupWindow(setupCompleteResponse, () => {
    revealed = true;
  });

  await waitFor(() => revealed);
  await settle();
  expect(document.querySelector(".step-card")).toBeNull();
});

it("hands off instead of prompting sign-in when the auth check is unavailable", async () => {
  let revealed = false;
  await mountSetupWindow(setupUnavailableAuthResponse, () => {
    revealed = true;
  });

  await waitFor(() => revealed);
  await settle();
  expect(document.querySelector(".step-card")).toBeNull();
  expect(pageText()).not.toContain("Sign in to Docker");
});

it("reveals the main window on boot with an unavailable auth check", async () => {
  const tauri = installTauri();
  let shown = false;
  tauri.handle("check_setup", () => structuredClone(setupUnavailableAuthResponse));
  tauri.handle("plugin:window|show", () => {
    shown = true;
  });
  mounted = mountApp(<App />, tauri);

  await waitFor(() => shown);
  expect(document.querySelector(".rail")).not.toBeNull();
});

it("keeps the main window hidden on boot while a confirmed sign-out remains", async () => {
  const tauri = installTauri();
  let shown = false;
  tauri.handle("check_setup", () => structuredClone(setupLoginPendingResponse));
  tauri.handle("plugin:window|show", () => {
    shown = true;
  });
  mounted = mountApp(<App />, tauri);

  await waitFor(() => document.querySelector(".rail") !== null);
  await settle();
  expect(shown).toBe(false);
});

it("renders the CLI explanation and issues with a retry when the auth check is unavailable", async () => {
  const tauri = installTauri();
  let status: SetupStatusDto = structuredClone(setupCliMissingResponse);
  tauri.handle("check_setup", () => structuredClone(status));
  tauri.handle("reveal_main", () => {});
  mounted = mountApp(<SetupWindow />, tauri);

  // Install first, then let the install check find the CLI present but the
  // daemon unreachable, so the sign-in verdict is unavailable.
  await waitFor(() => stepHeading() === "Install the sbx CLI");
  status = setupUnavailableAuthResponse;
  await act(async () => {
    buttonWithText("Check install")!.click();
  });
  await waitFor(() => pageText().includes("Done — you’re good to go."));
  const signInStep = document.querySelector<HTMLButtonElement>('[aria-label="Step 2: Sign in"]');
  expect(signInStep).not.toBeNull();
  await act(async () => {
    signInStep!.click();
  });
  await waitFor(() => pageText().includes("Couldn’t check your Docker sign-in"));

  expect(pageText()).toContain("Could not verify your Docker sign-in.");
  expect(pageText()).toContain("The daemon did not answer.");
  expect(pageText()).toContain("Start Docker and check again.");
  expect(pageText()).toContain("sbx diagnose could not reach the sandbox daemon");
  expect(buttonWithText("Check again")).toBeDefined();
  expect(buttonWithText("Sign in")).toBeUndefined();

  // A retry that confirms the user is signed out replaces the unavailable
  // card with the real sign-in step.
  status = setupLoginPendingResponse;
  await act(async () => {
    buttonWithText("Check again")!.click();
  });
  await waitFor(() => stepHeading() === "Sign in to Docker");
  expect(buttonWithText("Sign in")).toBeDefined();
  expect(pageText()).not.toContain("Couldn’t check your Docker sign-in");
});
