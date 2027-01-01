/** Combobox popups are portaled and placed against their field. At the app's minimum window the Kit providers version list used to render in flow below the input, clipped by the scrolling pane; these tests pin the placement, the dialog portal host, the outside-click guard for the portaled list, and the keyboard highlight staying inside the menu. */

import { afterAll, afterEach, describe, expect, it } from "vite-plus/test";
import { page } from "vite-plus/test/browser";
import { act, useState } from "react";
import App from "../App";
import { Combobox } from "../common/components/Combobox";
import Secrets from "../features/settings/components/Secrets";
import { providerTags } from "./fixtures";
import { desktopViewport, installTauri, mountApp, type Mounted } from "./mount";
import { settle, waitFor, waitForEntrance } from "./wait";

const VERSIONS = [...providerTags];

let mounted: Mounted | null = null;

afterEach(() => {
  mounted?.unmount();
  mounted = null;
});

afterAll(async () => {
  await desktopViewport();
});

const click = async (element: HTMLElement | undefined, label: string) => {
  expect(element, `no control labelled ${label}`).toBeDefined();
  await act(async () => {
    element!.click();
    await settle(50);
  });
};

const button = (label: string) =>
  [...document.querySelectorAll<HTMLButtonElement>("button")].find((candidate) =>
    (candidate.getAttribute("aria-label") ?? candidate.textContent ?? "").includes(label),
  );

const pressKey = async (target: HTMLElement, key: string) => {
  await act(async () => {
    target.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true }));
    await settle(20);
  });
};

const openCombobox = async (input: HTMLInputElement) => {
  await act(async () => {
    input.focus();
    input.click();
    await settle(50);
  });
  await waitFor(() => document.querySelector(".comboboxlist") !== null);
  return document.querySelector<HTMLUListElement>(".comboboxlist")!;
};

const listRect = (list: HTMLElement) => list.getBoundingClientRect();

const selected = (list: HTMLElement) => [
  ...list.querySelectorAll<HTMLLIElement>('[role="option"]'),
];

/** The combobox picks on pointerdown so the input keeps focus. */
const pickOption = async (option: HTMLLIElement) => {
  await act(async () => {
    option.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));
    await settle(50);
  });
};

function Harness({ options }: { options: string[] }) {
  const [value, setValue] = useState("");
  return (
    <div style={{ padding: 40 }}>
      <Combobox
        value={value}
        onChange={setValue}
        options={options}
        placeholder="Pick one"
        label="Placement probe"
      />
    </div>
  );
}

/** A short scroll container pinned to the bottom edge so the menu must flip. */
function BottomHarness({ options }: { options: string[] }) {
  const [value, setValue] = useState("");
  return (
    <div
      id="short-wrapper"
      style={{ position: "fixed", left: 24, bottom: 16, width: 240, height: 120, overflow: "auto" }}
    >
      <div style={{ height: 320 }} />
      <Combobox
        value={value}
        onChange={setValue}
        options={options}
        placeholder="Pick one"
        label="Clipped probe"
      />
    </div>
  );
}

describe("combobox placement", () => {
  it("keeps the Kit providers version list inside a 600x480 window", async () => {
    await page.viewport(600, 480);
    mounted = mountApp(<App />, installTauri());
    await waitFor(() => document.querySelector(".rail button") !== null);
    await click(button("Settings"), "Settings");
    await waitFor(() => document.querySelector(".settingslinks") !== null);
    await click(button("Kit providers"), "Kit providers");
    await waitForEntrance();

    const versionInput = () =>
      document.querySelector<HTMLInputElement>('input[role="combobox"][aria-label="Version"]');
    await waitFor(() => versionInput()?.value === "v4.0.0");
    // The scrolling pane that used to clip the in-flow list is real here.
    expect(document.querySelector(".panecontent")).not.toBeNull();

    const list = await openCombobox(versionInput()!);
    const field = versionInput()!;

    // Out of the scrolling pane and pinned to the window instead of the field.
    expect(getComputedStyle(list).position).toBe("fixed");
    expect(list.closest(".panecontent")).toBeNull();
    expect(list.parentElement).toBe(document.body);

    const bounds = listRect(list);
    expect(bounds.top).toBeGreaterThanOrEqual(0);
    expect(bounds.bottom).toBeLessThanOrEqual(window.innerHeight);
    expect(list.scrollHeight).toBeGreaterThan(list.clientHeight);
    expect(selected(list).map((option) => option.textContent)).toEqual(VERSIONS);

    // The first option sits fully inside the visible listbox, every option fits horizontally, and scrolling brings the last option fully into view.
    const initialOptions = selected(list);
    const firstRect = initialOptions[0].getBoundingClientRect();
    expect(firstRect.top, `${initialOptions[0].textContent} top`).toBeGreaterThanOrEqual(bounds.top);
    expect(firstRect.bottom, `${initialOptions[0].textContent} bottom`).toBeLessThanOrEqual(
      bounds.bottom,
    );
    for (const option of initialOptions) {
      const rect = option.getBoundingClientRect();
      expect(rect.left, `${option.textContent} left`).toBeGreaterThanOrEqual(bounds.left);
      expect(rect.right, `${option.textContent} right`).toBeLessThanOrEqual(bounds.right);
    }
    await act(async () => {
      list.scrollTop = list.scrollHeight;
      await settle(50);
    });
    const options = selected(list);
    const last = options[options.length - 1];
    const lastRect = last.getBoundingClientRect();
    const scrolled = listRect(list);
    expect(lastRect.top).toBeGreaterThanOrEqual(scrolled.top);
    expect(lastRect.bottom).toBeLessThanOrEqual(scrolled.bottom);

    await pickOption(last);
    await waitFor(() => field.value === "v1.0.0");
    expect(document.querySelector(".comboboxlist")).toBeNull();
    // The pointerdown preventDefault keeps the field focused for further typing.
    expect(document.activeElement).toBe(field);
  }, 90_000);

  it("flips above the field and escapes a short scroll container", async () => {
    await page.viewport(600, 480);
    mounted = mountApp(<BottomHarness options={VERSIONS.slice(0, 6)} />, installTauri());

    const wrapper = document.querySelector<HTMLDivElement>("#short-wrapper")!;
    await act(async () => {
      wrapper.scrollTop = wrapper.scrollHeight;
      await settle(50);
    });
    const input = document.querySelector<HTMLInputElement>('input[role="combobox"]')!;
    const fieldRect = input.getBoundingClientRect();
    // Near the bottom edge there is no room for the 200px menu below.
    expect(window.innerHeight - fieldRect.bottom).toBeLessThan(200);

    const list = await openCombobox(input);
    expect(getComputedStyle(list).position).toBe("fixed");
    expect(wrapper.contains(list)).toBe(false);
    expect(list.parentElement).toBe(document.body);

    const bounds = listRect(list);
    expect(bounds.bottom).toBeLessThanOrEqual(fieldRect.top);
    expect(bounds.top).toBeGreaterThanOrEqual(0);
    // Taller than the 120px scroll container it was rendered from.
    expect(bounds.height).toBeGreaterThan(wrapper.getBoundingClientRect().height);
  }, 90_000);

  it("portals the Add-secret Scope list into the dialog and ignores pointerdown on the list", async () => {
    await page.viewport(600, 480);
    mounted = mountApp(<Secrets />, installTauri());
    const addButton = [...document.querySelectorAll<HTMLButtonElement>("button")].find((button) =>
      button.textContent?.includes("Add secret"),
    );
    await waitFor(() => addButton !== undefined && !addButton.disabled);
    await click(addButton, "Add secret");
    await waitFor(() => document.querySelector("dialog[open]") !== null);
    // The dialog fades in over a transform, so measure against a settled open.
    await waitForEntrance();

    const input = document.querySelector<HTMLInputElement>(
      'input[role="combobox"][aria-label="Scope"]',
    )!;
    // Autofocus already opened the menu during the entrance; reopen it now that the dialog's transform has finished so placement is against final geometry.
    await pressKey(input, "Escape");
    await waitFor(() => document.querySelector(".comboboxlist") === null);
    const list = await openCombobox(input);

    const dialog = document.querySelector<HTMLDialogElement>("dialog[open]")!;
    expect(list.closest("dialog")).toBe(dialog);
    expect(getComputedStyle(list).position).toBe("fixed");
    const bounds = listRect(list);
    const dialogBounds = dialog.getBoundingClientRect();
    expect(bounds.top).toBeGreaterThanOrEqual(dialogBounds.top);
    expect(bounds.bottom).toBeLessThanOrEqual(dialogBounds.bottom);
    expect(bounds.left).toBeGreaterThanOrEqual(dialogBounds.left);
    expect(bounds.right).toBeLessThanOrEqual(dialogBounds.right);

    // The list is outside the field's root once portaled; a pointerdown on its background or scrollbar must not count as an outside click.
    await act(async () => {
      list.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));
      await settle(50);
    });
    expect(document.querySelector(".comboboxlist")).not.toBeNull();

    await pickOption(selected(list)[0]);
    await waitFor(() => input.value === "global");
    expect(document.querySelector(".comboboxlist")).toBeNull();
    expect(document.querySelector("dialog[open]")).not.toBeNull();
  }, 90_000);

  it("scrolls the keyboard highlight into the menu instead of offscreen", async () => {
    await page.viewport(600, 480);
    mounted = mountApp(<Harness options={VERSIONS} />, installTauri());

    const input = document.querySelector<HTMLInputElement>('input[role="combobox"]')!;
    const list = await openCombobox(input);
    for (let index = 1; index < VERSIONS.length; index++) await pressKey(input, "ArrowDown");

    const activeId = input.getAttribute("aria-activedescendant");
    expect(activeId).toBeTruthy();
    const active = document.getElementById(activeId!)!;
    expect(active.textContent).toBe("v1.0.0");
    const bounds = listRect(list);
    const activeRect = active.getBoundingClientRect();
    expect(activeRect.top).toBeGreaterThanOrEqual(bounds.top);
    expect(activeRect.bottom).toBeLessThanOrEqual(bounds.bottom);
    expect(list.scrollTop).toBeGreaterThan(0);

    // Enter picks the visible highlight and leaves the focus on the field.
    await pressKey(input, "Enter");
    await waitFor(() => input.value === "v1.0.0");
    expect(document.activeElement).toBe(input);
  }, 90_000);
});
