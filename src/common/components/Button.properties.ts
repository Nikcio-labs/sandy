import { always } from "../../test/properties/always.ts";

export const namedIcons = always({
  id: "button-icon-name",
  title: "Icon button accessible name",
  rule: "Icon-only buttons must have a name that describes the action.",
  components: ["actions--button"],
  selector: "button.iconbtn",
  check: () => {
    const icons = [...document.querySelectorAll("button.iconbtn")];
    const violations = icons
      .filter(
        (icon) =>
          !icon.getAttribute("aria-label")?.trim() &&
          !icon.getAttribute("aria-labelledby") &&
          !icon.textContent?.trim(),
      )
      .map((icon) => ({
        message: "Icon-only button has no aria-label, aria-labelledby, or visible text.",
        html: icon.outerHTML.slice(0, 200),
      }));
    return { checked: icons.length, violations };
  },
});

export const buttonPadding = always({
  id: "button-padding",
  title: "Button padding tokens",
  rule: "Boxed buttons use 8 × 16 px padding, small buttons 5 × 12, icon buttons 6 and text buttons 6 × 0. Compact toolbar and split controls have their own insets.",
  components: ["actions--button"],
  selector: "button:is(.btn,.iconbtn,.textbtn)",
  check: () => {
    const variants: [string, number, number][] = [
      [".setupwindow-close,.provider-addon-btn,.mixin-update .textbtn", 0, 0],
      [".provider-browse-btn", 0, 14],
      [".provider-field .path-row > .btn,.provider-input-group > .btn", 0, 16],
      [".open-split .btn.small:not(:only-child)", 5, 8],
      [".insbody .actions .btn,.open-split .btn:not(:only-child)", 8, 8],
      [".provider-rename-btn,.template-copy-path", 4, 4],
      [".secret-toggle,.insmcp-refresh,.provider-remove-btn", 5, 5],
      [".iconbtn", 6, 6],
      [".inspector-back", 12, 20],
      [".pane-back,.yaml-docs-btn", 2, 0],
      [".yaml-diagnostics-close", 2, 4],
      [".status-strip .btn.small", 2, 10],
      [".textbtn", 6, 0],
      [".btn.small", 5, 12],
      [".btn", 8, 16],
    ];
    const violations: { message: string; html?: string }[] = [];
    let checked = 0;
    for (const button of document.querySelectorAll("button:is(.btn,.iconbtn,.textbtn)")) {
      if (!button.checkVisibility()) continue;
      checked += 1;
      const [, y, x] = variants.find(([selector]) => button.matches(selector))!;
      const css = getComputedStyle(button);
      if (
        css.paddingTop !== `${y}px` ||
        css.paddingBottom !== `${y}px` ||
        css.paddingLeft !== `${x}px` ||
        css.paddingRight !== `${x}px`
      ) {
        violations.push({
          message: `Expected ${y}px ${x}px padding, found ${css.padding}.`,
          html: button.outerHTML.slice(0, 200),
        });
      }
      if (button.matches(".open-options")) {
        const width = button.getBoundingClientRect().width;
        if (width > 40) {
          violations.push({
            message: `Split button chevron trigger is too wide (${Math.round(width)}px; expected <= 40px).`,
            html: button.outerHTML.slice(0, 200),
          });
        }
      }
    }
    return { checked, violations };
  },
});

export const singleActionSpinner = always({
  id: "button-single-spinner",
  title: "At most one busy spinner per action surface",
  rule: "Within a single action group or inspector action panel, at most one button may show a busy spinner at a time.",
  components: ["actions--button"],
  selector: ".insbody,.actions,.actionbar",
  check: () => {
    if (document.querySelector(".sample")) return { checked: 0, violations: [] };
    const violations: { message: string; html?: string }[] = [];
    let checked = 0;
    for (const container of document.querySelectorAll(".insbody,.actions,.actionbar")) {
      if (!container.checkVisibility()) continue;
      checked += 1;
      const busyButtons = [...container.querySelectorAll("button")].filter((button) => {
        if (!button.checkVisibility()) return false;
        if (button.getAttribute("aria-busy") === "true") return true;
        return [...button.querySelectorAll(".spinner")].some((spinner) =>
          spinner.checkVisibility({ visibilityProperty: true }),
        );
      });
      if (busyButtons.length > 1) {
        violations.push({
          message: `Found ${busyButtons.length} busy/spinning buttons in the same action surface.`,
          html: busyButtons[1].outerHTML.slice(0, 200),
        });
      }
    }
    return { checked, violations };
  },
});

export const buttonSpacing = always({
  id: "button-spacing",
  title: "Action row button spacing",
  rule: "Standard action rows separate buttons by 8 px. Buttons have no extra margins; the parent owns the spacing.",
  components: ["actions--button", "layout--action-bar"],
  selector: ".actions",
  check: () => {
    const violations: { message: string; html?: string }[] = [];
    let checked = 0;
    for (const row of document.querySelectorAll(".actions")) {
      if (!row.checkVisibility() || !row.querySelector(":scope > button")) continue;
      checked += 1;
      const style = getComputedStyle(row);
      if (style.columnGap !== "8px" || style.rowGap !== "8px") {
        violations.push({
          message: `Expected 8px gap on action row, found ${style.gap}.`,
          html: row.outerHTML.slice(0, 200),
        });
      }
      for (const button of row.querySelectorAll(":scope > button")) {
        if (!button.computedStyleMap) continue;
        for (const side of ["top", "bottom", "left", "right"]) {
          const margin = button.computedStyleMap().get(`margin-${side}`);
          if (margin instanceof CSSUnitValue && margin.value !== 0) {
            violations.push({
              message: `Button inside .actions has non-zero ${side} margin (${String(margin)}).`,
              html: button.outerHTML.slice(0, 200),
            });
          }
        }
      }
    }
    return { checked, violations };
  },
});
