/** Kit providers layout guards: at the 600x480 minimum window the save bar must not cover or intercept the Version combobox and Refresh button on first paint, while staying reachable by scrolling; desktop keeps the two-column card and sticky save action. */

import { afterAll, afterEach, describe, expect, it } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";
import { act } from "react";
import App from "../App";
import type { ProviderDto } from "../domain/ipc/catalog";
import { providerTags } from "./fixtures";
import { desktopViewport, installTauri, mountApp, type Mounted } from "./mount";
import { settle, waitFor, waitForEntrance } from "./wait";

let mounted: Mounted | null = null;

afterEach(() => {
  mounted?.unmount();
  mounted = null;
});

afterAll(async () => {
  await desktopViewport();
});

const button = (label: string) =>
  [...document.querySelectorAll<HTMLButtonElement>("button")].find((candidate) =>
    (candidate.getAttribute("aria-label") ?? candidate.textContent ?? "").includes(label),
  );

const click = async (element: HTMLElement | undefined, label: string) => {
  expect(element, `no control labelled ${label}`).toBeDefined();
  await act(async () => {
    element!.click();
    await settle(50);
  });
};

const requireElement = <T extends Element>(selector: string): T => {
  const element = document.querySelector<T>(selector);
  expect(element, `missing ${selector}`).not.toBeNull();
  return element as T;
};

const setValue = async (element: HTMLInputElement, value: string) => {
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(
      element,
      value,
    );
    element.dispatchEvent(new Event("input", { bubbles: true }));
    await settle(50);
  });
};

const openProviders = async (width: number, height: number) => {
  await page.viewport(width, height);
  const mock = installTauri();
  let versionCalls = 0;
  let saveCalls = 0;
  mock.handle("provider_versions", (args) => {
    versionCalls += 1;
    const provider = args.provider as ProviderDto | undefined;
    return provider?.kind === "local" ? [] : [...providerTags];
  });
  mock.handle("save_providers", (args) => {
    saveCalls += 1;
    return args.providers;
  });
  mounted = mountApp(<App />, mock);
  await waitFor(() => document.querySelector(".rail button") !== null);
  await click(button("Settings"), "Settings");
  await waitFor(() => document.querySelector(".settingslinks") !== null);
  await click(button("Kit providers"), "Kit providers");
  await waitForEntrance();
  await waitFor(() => {
    const input = document.querySelector<HTMLInputElement>(
      'input[role="combobox"][aria-label="Version"]',
    );
    return input?.value === "v4.0.0";
  });
  return {
    versionCalls: () => versionCalls,
    saveCalls: () => saveCalls,
  };
};

describe("provider save bar layout", () => {
  it("leaves Version and Refresh clickable at 600x480 and keeps Save reachable by scrolling", async () => {
    const calls = await openProviders(600, 480);
    const pane = requireElement<HTMLElement>(".panecontent");
    const input = requireElement<HTMLInputElement>(
      'input[role="combobox"][aria-label="Version"]',
    );
    const refresh = requireElement<HTMLButtonElement>(
      '.provider-card button[aria-label="Refresh versions"]',
    );
    const save = requireElement<HTMLElement>(".provider-save");
    const saveButton = requireElement<HTMLButtonElement>('.provider-save button[type="submit"]');

    expect(pane.scrollTop).toBe(0);
    expect(document.body.innerText).toContain("Unsaved provider changes");
    const paneRect = pane.getBoundingClientRect();
    const inputRect = input.getBoundingClientRect();
    const refreshRect = refresh.getBoundingClientRect();
    const saveRect = save.getBoundingClientRect();
    expect(inputRect.top).toBeGreaterThanOrEqual(paneRect.top);
    expect(inputRect.bottom).toBeLessThanOrEqual(paneRect.bottom);
    expect(refreshRect.bottom).toBeLessThanOrEqual(paneRect.bottom);
    expect(saveRect.top).toBeGreaterThanOrEqual(Math.max(inputRect.bottom, refreshRect.bottom));

    const inputHit = document.elementFromPoint(
      inputRect.left + inputRect.width / 2,
      inputRect.top + inputRect.height / 2,
    );
    expect(inputHit).toBe(input);
    const refreshHit = document.elementFromPoint(
      refreshRect.left + refreshRect.width / 2,
      refreshRect.top + refreshRect.height / 2,
    );
    expect(refreshHit?.closest("button")).toBe(refresh);

    // The real pointer click lands on the field and opens the popup inside the window.
    await act(async () => {
      await page.elementLocator(input).click();
      await settle(50);
    });
    await waitFor(() => document.querySelector(".comboboxlist") !== null);
    const list = requireElement<HTMLElement>(".comboboxlist");
    const listRect = list.getBoundingClientRect();
    expect(listRect.top).toBeGreaterThanOrEqual(0);
    expect(listRect.bottom).toBeLessThanOrEqual(window.innerHeight);
    await act(async () => {
      input.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
      await settle(50);
    });
    await waitFor(() => document.querySelector(".comboboxlist") === null);

    const beforeRefresh = calls.versionCalls();
    await act(async () => {
      await page.elementLocator(refresh).click();
      await settle(100);
    });
    await waitFor(() => calls.versionCalls() > beforeRefresh);

    await act(async () => {
      pane.scrollTop = pane.scrollHeight;
      await settle(100);
    });
    const scrolledSaveRect = save.getBoundingClientRect();
    const scrolledButtonRect = saveButton.getBoundingClientRect();
    expect(scrolledSaveRect.top).toBeGreaterThanOrEqual(paneRect.top);
    expect(scrolledSaveRect.bottom).toBeLessThanOrEqual(window.innerHeight);
    expect(scrolledButtonRect.bottom).toBeLessThanOrEqual(window.innerHeight);
    const saveHit = document.elementFromPoint(
      scrolledButtonRect.left + scrolledButtonRect.width / 2,
      scrolledButtonRect.top + scrolledButtonRect.height / 2,
    );
    expect(saveHit?.closest("button")).toBe(saveButton);

    await act(async () => {
      await page.elementLocator(saveButton).click();
      await settle(100);
    });
    await waitFor(() => calls.saveCalls() === 1);
    await waitFor(() => document.body.innerText.includes("Provider configuration saved to disk."));
    expect(saveButton.disabled).toBe(true);
  }, 90_000);

  it("submits with Enter and keeps the validation alert in view at 600x480", async () => {
    const calls = await openProviders(600, 480);
    const repository = requireElement<HTMLInputElement>('input[id$="-repository"]');

    await setValue(repository, "");
    await act(async () => {
      repository.focus();
      await userEvent.keyboard("{Enter}");
      await settle(100);
    });
    await waitFor(() => document.querySelector(".provider-save .banner.error") !== null);
    expect(calls.saveCalls()).toBe(0);
    expect(repository.getAttribute("aria-invalid")).toBe("true");
    const banner = requireElement<HTMLElement>(".provider-save .banner.error");
    expect(banner.textContent).toContain("Give each provider a valid repository before saving.");
    const bannerRect = banner.getBoundingClientRect();
    expect(bannerRect.top).toBeGreaterThanOrEqual(0);
    expect(bannerRect.bottom).toBeLessThanOrEqual(window.innerHeight);

    await setValue(repository, "nikcio/docker-sandboxing");
    await act(async () => {
      repository.focus();
      await userEvent.keyboard("{Enter}");
      await settle(100);
    });
    await waitFor(() => calls.saveCalls() === 1);
    await waitFor(() => document.body.innerText.includes("Provider configuration saved to disk."));
  }, 90_000);

  it("keeps the two-column card and sticky save bar on desktop", async () => {
    await openProviders(1280, 800);
    const fields = requireElement<HTMLElement>(".provider-fields");
    expect(getComputedStyle(fields).gridTemplateColumns.split(/\s+/).filter(Boolean)).toHaveLength(
      2,
    );
    const input = requireElement<HTMLInputElement>(
      'input[role="combobox"][aria-label="Version"]',
    );
    const refresh = requireElement<HTMLButtonElement>(
      '.provider-card button[aria-label="Refresh versions"]',
    );
    const save = requireElement<HTMLElement>(".provider-save");
    const inputRect = input.getBoundingClientRect();
    const refreshRect = refresh.getBoundingClientRect();
    const saveRect = save.getBoundingClientRect();
    expect(getComputedStyle(save).position).toBe("sticky");
    expect(saveRect.top).toBeGreaterThanOrEqual(Math.max(inputRect.bottom, refreshRect.bottom));
    expect(saveRect.bottom).toBeLessThanOrEqual(window.innerHeight);
    const inputHit = document.elementFromPoint(
      inputRect.left + inputRect.width / 2,
      inputRect.top + inputRect.height / 2,
    );
    expect(inputHit).toBe(input);
    const refreshHit = document.elementFromPoint(
      refreshRect.left + refreshRect.width / 2,
      refreshRect.top + refreshRect.height / 2,
    );
    expect(refreshHit?.closest("button")).toBe(refresh);

    // Scrollable provider lists keep the save bar pinned at the bottom on desktop.
    await click(button("Add GitHub repo"), "Add GitHub repo");
    await click(button("Add GitHub repo"), "Add GitHub repo");
    const pane = requireElement<HTMLElement>(".panecontent");
    expect(pane.scrollHeight).toBeGreaterThan(pane.clientHeight);
    await act(async () => {
      pane.scrollTop = pane.scrollHeight;
      await settle(100);
    });
    expect(getComputedStyle(save).position).toBe("sticky");
    const pinnedRect = save.getBoundingClientRect();
    expect(pinnedRect.top).toBeGreaterThanOrEqual(pane.getBoundingClientRect().top);
    expect(pinnedRect.bottom).toBeLessThanOrEqual(window.innerHeight);
  }, 90_000);
});
