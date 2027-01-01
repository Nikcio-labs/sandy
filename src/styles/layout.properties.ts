import { always } from "../test/properties/always.ts";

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
