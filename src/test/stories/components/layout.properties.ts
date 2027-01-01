import { always } from "../../properties/always.ts";

export const headings = always(
  "Page headers have a title and announce subtitle changes. Pane headings accept focus and name the way back.",
  ["layout--page-heading", "layout--pane-header", "layout--detail-pane"],
  () => {
    for (const header of document.querySelectorAll(".pagehead")) {
      if (
        !header.querySelector("h1")?.textContent?.trim() ||
        header.querySelector('p:not([role="status"])')
      )
        throw new Error(`Invalid page header: ${header.textContent}`);
    }
    for (const header of document.querySelectorAll(".panehead")) {
      if (
        !header.querySelector('.pane-title[tabindex="-1"]') ||
        !header.querySelector('.pane-back[aria-label^="Back to "]')
      )
        throw new Error(`Incomplete pane navigation: ${header.textContent}`);
    }
  },
);

export const splashStatus = always(
  "The splash announces a single polite status. Its artwork and sheen are decorative.",
  ["layout--splash"],
  () => {
    for (const stage of document.querySelectorAll(".splash-stage")) {
      if (
        !stage.closest('[role="status"][aria-live="polite"]') ||
        !stage.querySelector(".splash-status")?.textContent?.trim() ||
        stage.querySelectorAll(':is(.splash-art,.splash-sheen)[aria-hidden="true"]').length !== 2
      )
        throw new Error("Invalid splash announcement.");
    }
  },
);

export const dialogFocus = always(
  "While a modal is open, focus cannot move to another control outside the top dialog.",
  ["layout--detail-pane", "selection--combobox", "selection--open-combobox", "inputs--secret"],
  () => {
    const modals = [
      ...document.querySelectorAll('dialog:modal,[role="dialog"][aria-modal="true"]'),
    ].filter((el) => el.checkVisibility());
    const modal = modals.reverse().find((el) => el.matches(":modal")) ?? modals[0];
    const focused = document.activeElement;
    // Chromium can put focus on browser chrome when tabbing past the last control.
    if (modal && focused && focused !== document.body && !modal.contains(focused)) {
      throw new Error(`Focus escaped to ${focused.outerHTML.slice(0, 180)}`);
    }
  },
);

export const evenSpacing = always(
  "Fixed gaps and positive margins use even pixels. Automatic alignment and negative optical offsets are independent of spacing.",
  [],
  () => {
    // Typed OM preserves auto margins; getComputedStyle returns their resolved, often fractional size.
    if (!Element.prototype.computedStyleMap) return;
    for (const element of document.querySelectorAll<HTMLElement>(
      "#root *,#storybook-root *,.sample *,.app *,.appdialog *,.select-list,.comboboxlist,.infotip-bubble",
    )) {
      if (!(element instanceof HTMLElement) || !element.checkVisibility()) continue;
      const style = element.computedStyleMap();
      for (const key of [
        "row-gap",
        "column-gap",
        "margin-top",
        "margin-bottom",
        "margin-left",
        "margin-right",
      ]) {
        const distance = style.get(key);
        if (
          distance instanceof CSSUnitValue &&
          distance.unit === "px" &&
          distance.value > 0 &&
          distance.value % 2 !== 0
        )
          throw new Error(`${element.tagName}.${element.className}: ${key} is ${String(distance)}`);
      }
    }
  },
);
