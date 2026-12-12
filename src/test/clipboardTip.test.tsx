import { expect, it } from "vite-plus/test";
import { act } from "react";
import App from "../App";
import { installTauri, mountApp } from "./mount";
import { settle, waitFor } from "./wait";
import {
  setupCompleteResponse,
  setupImagePasteOffResponse,
  setupLoginPendingResponse,
} from "./fixtures";

const tip = () => document.querySelector(".clipboard-tip");

it("shows the clipboard tip once and keeps it dismissed after a restart", async () => {
  const tauri = installTauri();
  let dismissed = false;
  tauri.handle("check_setup", () => structuredClone(setupImagePasteOffResponse));
  tauri.handle("get_preferences", () => ({ clipboard_tip_dismissed: dismissed }));
  tauri.handle("dismiss_clipboard_tip", () => {
    dismissed = true;
    return { clipboard_tip_dismissed: true };
  });

  const mounted = mountApp(<App />, tauri);
  try {
    await waitFor(() => tip() !== null);
    const close = document.querySelector<HTMLButtonElement>(
      '[aria-label="Dismiss clipboard tip"]',
    );
    expect(close).not.toBeNull();
    await act(async () => {
      close!.click();
    });
    await waitFor(() => dismissed);
    await waitFor(() => tip() === null);
    expect(document.activeElement?.id).toBe("main-content");
  } finally {
    mounted.unmount();
  }

  // A fresh mount stands in for the next app launch: the backend's stored
  // preference decides, not this session's React state.
  const restarted = mountApp(<App />, tauri);
  try {
    await waitFor(() => document.querySelector(".rail") !== null);
    // Let the preference read resolve before asserting the tip stays hidden.
    await settle();
    expect(tip()).toBeNull();
  } finally {
    restarted.unmount();
  }
});

it("does not show the clipboard tip when setup is not ready or the setting is on", async () => {
  const tauri = installTauri();
  tauri.handle("check_setup", () => structuredClone(setupCompleteResponse));

  const mounted = mountApp(<App />, tauri);
  try {
    await waitFor(() => document.querySelector(".rail") !== null);
    expect(tip()).toBeNull();
  } finally {
    mounted.unmount();
  }

  tauri.handle("check_setup", () => structuredClone(setupLoginPendingResponse));
  const signedOut = mountApp(<App />, tauri);
  try {
    await waitFor(() => document.querySelector(".rail") !== null);
    expect(tip()).toBeNull();
  } finally {
    signedOut.unmount();
  }
});

it("opens Settings from the tip and records the dismissal", async () => {
  const tauri = installTauri();
  let dismissed = false;
  tauri.handle("check_setup", () => structuredClone(setupImagePasteOffResponse));
  tauri.handle("get_preferences", () => ({ clipboard_tip_dismissed: dismissed }));
  tauri.handle("dismiss_clipboard_tip", () => {
    dismissed = true;
    return { clipboard_tip_dismissed: true };
  });

  const mounted = mountApp(<App />, tauri);
  try {
    await waitFor(() => tip() !== null);
    const open = [...document.querySelectorAll<HTMLButtonElement>(".clipboard-tip button")].find(
      (button) => button.textContent?.trim() === "Open Settings",
    );
    expect(open).toBeDefined();
    await act(async () => {
      open!.click();
    });
    await waitFor(() => {
      const host = document.querySelector(".pagehost");
      return host !== null && !host.hasAttribute("hidden");
    });
    await waitFor(() => dismissed);
    expect(tip()).toBeNull();
    expect(document.activeElement?.id).toBe("main-content");
  } finally {
    mounted.unmount();
  }
});

it("keeps the clipboard tip hidden when the dismissed preference cannot be read", async () => {
  const tauri = installTauri();
  tauri.handle("check_setup", () => structuredClone(setupImagePasteOffResponse));
  tauri.handle("get_preferences", () => {
    throw new Error("The preferences file could not be read.");
  });

  const mounted = mountApp(<App />, tauri);
  try {
    await waitFor(() => document.querySelector(".rail") !== null);
    await settle();
    expect(tip()).toBeNull();
  } finally {
    mounted.unmount();
  }
});
