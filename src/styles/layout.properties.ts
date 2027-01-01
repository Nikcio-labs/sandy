import { always } from "../test/properties/always.ts";

export const evenSpacing = always({
  id: "even-spacing",
  title: "Even-pixel gaps and margins",
  rule: "Fixed gaps and positive margins use even pixels. Automatic alignment and negative optical offsets are independent of spacing.",
  components: [],
  check: () => {
    // Typed OM preserves auto margins; getComputedStyle returns their resolved, often fractional size.
    if (!Element.prototype.computedStyleMap) return { checked: 0, violations: [] };
    const violations: { message: string; html?: string; selector?: string }[] = [];
    let checked = 0;
    for (const element of document.querySelectorAll<HTMLElement>(
      "#root *,#storybook-root *,.sample *,.app *,.appdialog *,.select-list,.comboboxlist,.infotip-bubble",
    )) {
      if (!(element instanceof HTMLElement) || !element.checkVisibility()) continue;
      checked += 1;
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
        ) {
          violations.push({
            message: `${key} is ${String(distance)} (expected an even pixel value).`,
            html: element.outerHTML.slice(0, 200),
            selector: element.id ? `#${CSS.escape(element.id)}` : undefined,
          });
        }
      }
    }
    return { checked, violations };
  },
});
