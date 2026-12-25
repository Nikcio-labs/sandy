/** Combobox popups are portaled and placed against their field. At the app's minimum window the Kit providers version list used to render in flow below the input, clipped by the scrolling pane; these tests pin the placement, the dialog portal host, the outside-click guard for the portaled list, and the keyboard highlight staying inside the menu. */

import { afterAll, afterEach, describe, expect, it } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";
import { act, useEffect, useRef, useState } from "react";
import App from "../App";
import { Combobox } from "../common/components/Combobox";
import { SelectField } from "../common/components/SelectField";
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

function FocusHarness({ options }: { options: string[] }) {
  const [value, setValue] = useState("");
  return (
    <div style={{ padding: 40 }}>
      <button type="button">Before field</button>
      <Combobox
        value={value}
        onChange={setValue}
        options={options}
        placeholder="Pick one"
        label="Focus probe"
      />
      <button type="button">After field</button>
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

/** A scroll pane that clips its field, beside an unrelated scroll pane. */
function PaneScrollHarness({ options }: { options: string[] }) {
  const [value, setValue] = useState("");
  return (
    <div style={{ display: "flex", gap: 24 }}>
      <div
        id="clipped-pane"
        style={{ width: 280, height: 120, overflowY: "auto", border: "1px solid #ccc" }}
      >
        <div style={{ height: 180 }} />
        <Combobox
          value={value}
          onChange={setValue}
          options={options}
          placeholder="Pick one"
          label="Clipped pane probe"
        />
        <div style={{ height: 180 }} />
      </div>
      <div
        id="unrelated-pane"
        style={{ width: 80, height: 120, overflowY: "auto", border: "1px solid #ccc" }}
      >
        <div style={{ height: 400 }} />
      </div>
    </div>
  );
}

function SelectPaneHarness({ options }: { options: string[] }) {
  const [value, setValue] = useState(options[0] ?? "");
  return (
    <div
      id="select-pane"
      style={{ width: 280, height: 120, overflowY: "auto", border: "1px solid #ccc" }}
    >
      <div style={{ height: 180 }} />
      <SelectField
        label="Select pane probe"
        value={value}
        onChange={(event) => setValue(event.target.value)}
      >
        {options.map((option) => (
          <option key={option} value={option}>
            {option}
          </option>
        ))}
      </SelectField>
      <div style={{ height: 180 }} />
    </div>
  );
}

/** A top-layer dialog that scrolls its own content and sits inside a tiny clipping ancestor. */
function DialogScrollHarness({ options }: { options: string[] }) {
  const [value, setValue] = useState("");
  const dialogRef = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) dialog.showModal();
    return () => {
      if (dialog?.open) dialog.close();
    };
  }, []);
  return (
    <div style={{ width: 10, height: 10, overflow: "hidden" }}>
      <dialog
        ref={dialogRef}
        id="scroll-dialog"
        style={{
          width: 400,
          height: 320,
          padding: 0,
          border: 0,
          margin: "auto",
          overflowY: "auto",
        }}
      >
        <div style={{ height: 12 }} />
        <div style={{ padding: "0 16px" }}>
          <Combobox
            value={value}
            onChange={setValue}
            options={options}
            placeholder="Pick one"
            label="Dialog probe"
          />
        </div>
        <div style={{ height: 400 }} />
      </dialog>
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
    expect(list.tabIndex).toBe(-1);

    const bounds = listRect(list);
    expect(bounds.top).toBeGreaterThanOrEqual(0);
    expect(bounds.bottom).toBeLessThanOrEqual(window.innerHeight);
    expect(list.scrollHeight).toBeGreaterThan(list.clientHeight);
    expect(selected(list).map((option) => option.textContent)).toEqual(VERSIONS);

    // Every option lays out inside the window; the menu itself scrolls so the last one can be brought fully into view and clicked.
    for (const option of selected(list)) {
      const rect = option.getBoundingClientRect();
      expect(rect.top, `${option.textContent} top`).toBeGreaterThanOrEqual(0);
      expect(rect.bottom, `${option.textContent} bottom`).toBeLessThanOrEqual(window.innerHeight);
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

  it("closes when focus leaves, keeps pointer presses on the list, and keeps the list out of tab order", async () => {
    await page.viewport(600, 480);
    mounted = mountApp(<FocusHarness options={VERSIONS.slice(0, 4)} />, installTauri());
    const input = document.querySelector<HTMLInputElement>('input[role="combobox"]')!;
    const before = button("Before field");
    const after = button("After field");

    let list = await openCombobox(input);
    expect(list.tabIndex).toBe(-1);
    // Focus moving onward (Tab/Shift+Tab/programmatic) closes the popup.
    await act(async () => {
      after!.focus();
      await settle(30);
    });
    expect(document.querySelector(".comboboxlist")).toBeNull();
    expect(document.activeElement).toBe(after);

    list = await openCombobox(input);
    await act(async () => {
      before!.focus();
      await settle(30);
    });
    expect(document.querySelector(".comboboxlist")).toBeNull();
    expect(document.activeElement).toBe(before);

    list = await openCombobox(input);
    await act(async () => {
      input.blur();
      await settle(30);
    });
    expect(document.querySelector(".comboboxlist")).toBeNull();

    // A pointer press on the portaled list's own background/scrollbar does not dismiss it, and focusing it from that press keeps it open.
    list = await openCombobox(input);
    await act(async () => {
      list.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));
      await settle(20);
      list.focus();
      await settle(30);
    });
    expect(document.querySelector(".comboboxlist")).not.toBeNull();
    expect(document.activeElement).toBe(list);
    await pressKey(list, "Escape");
    await waitFor(() => document.querySelector(".comboboxlist") === null);
    expect(document.activeElement).toBe(input);

    // Escape from the list closes only the list, and an option pick still selects and closes.
    list = await openCombobox(input);
    await act(async () => {
      list.focus();
      await settle(20);
    });
    expect(document.querySelector(".comboboxlist")).not.toBeNull();
    await pressKey(list, "Escape");
    await waitFor(() => document.querySelector(".comboboxlist") === null);

    list = await openCombobox(input);
    await pickOption(selected(list)[1]);
    await waitFor(() => input.value === VERSIONS[1]);
    expect(document.querySelector(".comboboxlist")).toBeNull();

    // A pointer pick must not leave the list-background guard armed for the next open.
    list = await openCombobox(input);
    await act(async () => {
      input.blur();
      await settle(30);
    });
    expect(document.querySelector(".comboboxlist")).toBeNull();
    expect(input.getAttribute("aria-expanded")).toBe("false");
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

  it("portals the Add-secret Scope list into the dialog without auto-opening on mount", async () => {
    await page.viewport(600, 480);
    mounted = mountApp(<Secrets />, installTauri());
    const addButton = [...document.querySelectorAll<HTMLButtonElement>("button")].find((button) =>
      button.textContent?.includes("Add secret"),
    );
    await waitFor(() => addButton !== undefined && !addButton.disabled);
    await click(addButton, "Add secret");
    await waitFor(() => document.querySelector("dialog[open]") !== null);
    const input = document.querySelector<HTMLInputElement>(
      'input[role="combobox"][aria-label="Scope"]',
    )!;
    // Autofocus lands on Scope without opening its list over the form.
    expect(document.activeElement).toBe(input);
    expect(input.getAttribute("aria-expanded")).toBe("false");
    expect(document.querySelector(".comboboxlist")).toBeNull();
    // The dialog fades in over a transform, so measure against a settled open.
    await waitForEntrance();
    expect(document.querySelector(".comboboxlist")).toBeNull();

    const list = await openCombobox(input);

    const dialog = document.querySelector<HTMLDialogElement>("dialog[open]")!;
    expect(list.closest("dialog")).toBe(dialog);
    expect(getComputedStyle(list).position).toBe("fixed");
    expect(list.tabIndex).toBe(-1);
    const bounds = listRect(list);
    const fieldRect = input.getBoundingClientRect();
    const dialogBounds = dialog.getBoundingClientRect();
    expect(bounds.top).toBeGreaterThanOrEqual(dialogBounds.top);
    expect(bounds.bottom).toBeLessThanOrEqual(dialogBounds.bottom);
    expect(bounds.left).toBeGreaterThanOrEqual(dialogBounds.left);
    expect(bounds.right).toBeLessThanOrEqual(dialogBounds.right);
    expect(Math.abs(bounds.left - fieldRect.left)).toBeLessThanOrEqual(1);
    expect(Math.abs(bounds.width - fieldRect.width)).toBeLessThanOrEqual(1);
    expect(Math.abs(bounds.top - fieldRect.bottom - 4)).toBeLessThanOrEqual(1);

    // The list is outside the field's root once portaled; a pointer press/focus on its background or scrollbar must not count as an outside click.
    await act(async () => {
      list.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));
      await settle(50);
      list.focus();
      await settle(30);
    });
    expect(document.querySelector(".comboboxlist")).not.toBeNull();
    expect(document.activeElement).toBe(list);

    await pickOption(selected(list)[0]);
    await waitFor(() => input.value === "global");
    expect(document.querySelector(".comboboxlist")).toBeNull();
    expect(document.querySelector("dialog[open]")).not.toBeNull();
  }, 90_000);

  it("closes the Add-secret popup when Tab or Shift+Tab leaves a field", async () => {
    await page.viewport(600, 480);
    mounted = mountApp(<Secrets />, installTauri());
    const addButton = () => button("Add secret");
    await waitFor(() => addButton() !== undefined && !addButton()!.disabled);
    await click(addButton(), "Add secret");
    await waitFor(() => document.querySelector("dialog[open]") !== null);
    await waitForEntrance();

    const dialog = document.querySelector<HTMLDialogElement>("dialog[open]")!;
    const fieldInput = (labelText: string) => {
      const label = [...dialog.querySelectorAll("label")].find(
        (candidate) => candidate.textContent?.trim() === labelText,
      );
      return label ? document.getElementById(label.htmlFor) : null;
    };
    const scope = fieldInput("Scope") as HTMLInputElement;
    const name = document.querySelector<HTMLInputElement>(
      'input[role="combobox"][aria-label="Secret name"]',
    )!;
    const valueInput = fieldInput("New value") as HTMLInputElement;

    // Open Scope, then Tab: focus lands on Secret name and only that field remains focused, with no popup open.
    await openCombobox(scope);
    await act(async () => {
      await userEvent.tab();
      await settle(60);
    });
    expect(document.activeElement).toBe(name);
    expect(scope.getAttribute("aria-expanded")).toBe("false");
    expect(document.querySelector(".comboboxlist")).toBeNull();

    // Typing opens Secret name's popup; Tab away to New value closes it.
    await act(async () => {
      await userEvent.keyboard("gh");
      await settle(60);
    });
    expect(document.querySelector(".comboboxlist")).not.toBeNull();
    await act(async () => {
      await userEvent.tab();
      await settle(60);
    });
    expect(document.activeElement).toBe(valueInput);
    expect(name.getAttribute("aria-expanded")).toBe("false");
    expect(document.querySelector(".comboboxlist")).toBeNull();

    // Shift+Tab back to Secret name; the popup opens on typing and closes when Shift+Tab moves on to Scope.
    await act(async () => {
      await userEvent.tab({ shift: true });
      await settle(60);
    });
    expect(document.activeElement).toBe(name);
    await act(async () => {
      await userEvent.keyboard("g");
      await settle(60);
    });
    expect(document.querySelector(".comboboxlist")).not.toBeNull();
    await act(async () => {
      await userEvent.tab({ shift: true });
      await settle(60);
    });
    expect(document.activeElement).toBe(scope);
    expect(document.querySelector(".comboboxlist")).toBeNull();
  }, 90_000);

  it("re-measures Add-secret placement when validation feedback moves the dialog", async () => {
    await page.viewport(600, 480);
    mounted = mountApp(<Secrets />, installTauri());
    const addButton = () => button("Add secret");
    await waitFor(() => addButton() !== undefined && !addButton()!.disabled);
    await click(addButton(), "Add secret");
    await waitFor(() => document.querySelector("dialog[open]") !== null);
    await waitForEntrance();

    const dialog = document.querySelector<HTMLDialogElement>("dialog[open]")!;
    const scope = document.querySelector<HTMLInputElement>(
      'input[role="combobox"][aria-label="Scope"]',
    )!;
    const before = dialog.getBoundingClientRect();
    await openCombobox(scope);
    const list = document.querySelector<HTMLUListElement>(".comboboxlist")!;

    // An invalid scope shows feedback while typing, growing and re-centering the dialog without closing the open list.
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(scope, "a b");
      scope.dispatchEvent(new Event("input", { bubbles: true }));
      await settle(80);
    });
    await waitFor(() => dialog.querySelector('[role="alert"]') !== null);
    const after = dialog.getBoundingClientRect();
    expect(Math.abs(after.top - before.top) > 1 || Math.abs(after.height - before.height) > 1).toBe(
      true,
    );
    const align = () => {
      const fieldRect = scope.getBoundingClientRect();
      const bounds = listRect(list);
      return (
        Math.abs(bounds.left - fieldRect.left) <= 1 &&
        Math.abs(bounds.width - fieldRect.width) <= 1 &&
        Math.abs(bounds.top - fieldRect.bottom - 4) <= 1
      );
    };
    await waitFor(align);
    expect(document.querySelectorAll(".comboboxlist")).toHaveLength(1);
  }, 90_000);

  it("re-measures placement when the menu is opened during the dialog entrance", async () => {
    await page.viewport(600, 480);
    mounted = mountApp(<Secrets />, installTauri());
    const addButton = () => button("Add secret");
    await waitFor(() => addButton() !== undefined && !addButton()!.disabled);
    await click(addButton(), "Add secret");
    await waitFor(() => document.querySelector("dialog[open]") !== null);
    const scope = document.querySelector<HTMLInputElement>(
      'input[role="combobox"][aria-label="Scope"]',
    )!;
    const dialog = document.querySelector<HTMLDialogElement>("dialog[open]")!;
    await act(async () => {
      scope.click();
      await settle(20);
    });
    await waitFor(() => document.querySelector(".comboboxlist") !== null);
    const list = document.querySelector<HTMLUListElement>(".comboboxlist")!;
    await waitForEntrance();
    const align = () => {
      const fieldRect = scope.getBoundingClientRect();
      const bounds = listRect(list);
      const dialogBounds = dialog.getBoundingClientRect();
      return (
        Math.abs(bounds.left - fieldRect.left) <= 1 &&
        Math.abs(bounds.width - fieldRect.width) <= 1 &&
        Math.abs(bounds.top - fieldRect.bottom - 4) <= 1 &&
        bounds.top >= dialogBounds.top &&
        bounds.bottom <= dialogBounds.bottom
      );
    };
    await waitFor(align);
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

  it("closes when its field leaves a clipping pane, but not on menu or unrelated scroll", async () => {
    await page.viewport(600, 480);
    mounted = mountApp(<PaneScrollHarness options={VERSIONS} />, installTauri());

    const pane = document.querySelector<HTMLDivElement>("#clipped-pane")!;
    const unrelated = document.querySelector<HTMLDivElement>("#unrelated-pane")!;
    const input = document.querySelector<HTMLInputElement>('input[role="combobox"]')!;
    await act(async () => {
      pane.scrollTop = 140;
      await settle(50);
    });
    const list = await openCombobox(input);

    // Scrolling an unrelated pane changes nothing about the field.
    await act(async () => {
      unrelated.scrollTop = 120;
      await settle(60);
    });
    expect(document.querySelector(".comboboxlist")).toBe(list);

    // Scrolling inside the menu itself must not dismiss it.
    await act(async () => {
      list.scrollTop = list.scrollHeight;
      list.dispatchEvent(new Event("scroll"));
      await settle(60);
    });
    expect(document.querySelector(".comboboxlist")).toBe(list);
    expect(list.scrollTop).toBeGreaterThan(0);

    // Partial clipping still leaves the field visible, so the menu stays attached.
    await act(async () => {
      const paneTop = pane.getBoundingClientRect().top;
      pane.scrollTop += input.getBoundingClientRect().top - (paneTop - 34);
      await settle(80);
    });
    expect(pane.getBoundingClientRect().top - input.getBoundingClientRect().top).toBeLessThan(44);
    expect(document.querySelector(".comboboxlist")).toBe(list);

    // Once the field is fully above the pane's clip edge, the menu closes cleanly.
    await act(async () => {
      pane.scrollTop += 20;
      await settle(80);
    });
    await waitFor(() => document.querySelector(".comboboxlist") === null);
    expect(input.getAttribute("aria-expanded")).toBe("false");
  }, 90_000);

  it("closes a scrolled-out SelectField menu while keeping its list scroll and focus intact", async () => {
    await page.viewport(600, 480);
    mounted = mountApp(<SelectPaneHarness options={VERSIONS} />, installTauri());

    const pane = document.querySelector<HTMLDivElement>("#select-pane")!;
    const trigger = document.querySelector<HTMLButtonElement>(".select-control")!;
    await act(async () => {
      pane.scrollTop = 140;
      trigger.focus();
      trigger.click();
      await settle(60);
    });
    await waitFor(() => document.querySelector(".select-list") !== null);
    const list = document.querySelector<HTMLSpanElement>(".select-list")!;

    await act(async () => {
      list.scrollTop = list.scrollHeight;
      list.dispatchEvent(new Event("scroll"));
      await settle(60);
    });
    expect(document.querySelector(".select-list")).toBe(list);
    expect(list.scrollTop).toBeGreaterThan(0);

    await act(async () => {
      pane.scrollTop = 420;
      await settle(80);
    });
    await waitFor(() => document.querySelector(".select-list") === null);
    expect(trigger.getAttribute("aria-expanded")).toBe("false");
    expect(document.activeElement).toBe(trigger);
  }, 90_000);

  it("keeps a dialog combobox popup inside the dialog and closes when its field scrolls out", async () => {
    await page.viewport(600, 480);
    mounted = mountApp(<DialogScrollHarness options={VERSIONS} />, installTauri());
    await waitFor(() => document.querySelector("dialog[open]") !== null);

    const dialog = document.querySelector<HTMLDialogElement>("#scroll-dialog")!;
    const input = document.querySelector<HTMLInputElement>('input[role="combobox"]')!;
    const list = await openCombobox(input);
    const dialogBounds = dialog.getBoundingClientRect();
    const bounds = listRect(list);
    expect(bounds.top).toBeGreaterThanOrEqual(dialogBounds.top);
    expect(bounds.bottom).toBeLessThanOrEqual(dialogBounds.bottom);
    expect(bounds.left).toBeGreaterThanOrEqual(dialogBounds.left);
    expect(bounds.right).toBeLessThanOrEqual(dialogBounds.right);

    // Scrolling the menu itself keeps it open.
    await act(async () => {
      list.scrollTop = list.scrollHeight;
      list.dispatchEvent(new Event("scroll"));
      await settle(60);
    });
    expect(document.querySelector(".comboboxlist")).toBe(list);

    // Scrolling the dialog so the field leaves its bounds closes the menu.
    await act(async () => {
      dialog.scrollTop = dialog.scrollHeight;
      await settle(80);
    });
    await waitFor(() => document.querySelector(".comboboxlist") === null);
    expect(input.getAttribute("aria-expanded")).toBe("false");
    expect(dialog.open).toBe(true);
  }, 90_000);
});
