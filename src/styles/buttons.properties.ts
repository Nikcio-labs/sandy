import { always } from "../test/properties/always.ts";

export const namedIcons = always(
  "Icon-only buttons must have a name that describes the action.",
  ["actions--icon-button"],
  () => {
    for (const icon of document.querySelectorAll("button.iconbtn")) {
      if (
        !icon.getAttribute("aria-label")?.trim() &&
        !icon.getAttribute("aria-labelledby") &&
        !icon.textContent?.trim()
      )
        throw new Error(`Unnamed icon button: ${icon.outerHTML.slice(0, 160)}`);
    }
  },
);

export const buttonPadding = always(
  "Boxed buttons use 8 × 16 px padding, small buttons 5 × 12, icon buttons 6 and text buttons 6 × 0. Compact toolbar and split controls have their own insets.",
  ["actions--button", "actions--icon-button", "actions--text-button"],
  () => {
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
      [".textbtn", 6, 0],
      [".btn.small", 5, 12],
      [".btn", 8, 16],
    ];
    for (const button of document.querySelectorAll("button:is(.btn,.iconbtn,.textbtn)")) {
      if (!button.checkVisibility()) continue;
      const [, y, x] = variants.find(([selector]) => button.matches(selector))!;
      const css = getComputedStyle(button);
      if (
        css.paddingTop !== `${y}px` ||
        css.paddingBottom !== `${y}px` ||
        css.paddingLeft !== `${x}px` ||
        css.paddingRight !== `${x}px`
      ) {
        throw new Error(
          `${button.className} (${button.textContent?.trim()}): padding ${css.padding}, expected ${y}px ${x}px`,
        );
      }
    }
  },
);

export const buttonSpacing = always(
  "Standard action rows separate buttons by 8 px. Buttons have no extra margins; the parent owns the spacing.",
  ["actions--button", "actions--icon-button", "actions--text-button"],
  () => {
    for (const row of document.querySelectorAll(".actions,.sample-presets")) {
      if (!row.checkVisibility() || !row.querySelector(":scope > button")) continue;
      const style = getComputedStyle(row);
      if (style.columnGap !== "8px" || style.rowGap !== "8px")
        throw new Error(`${row.className}: gap ${style.gap}`);
      for (const button of row.querySelectorAll(":scope > button")) {
        if (!button.computedStyleMap) continue;
        for (const side of ["top", "bottom", "left", "right"]) {
          const margin = button.computedStyleMap().get(`margin-${side}`);
          if (margin instanceof CSSUnitValue && margin.value !== 0)
            throw new Error(`${button.className}: ${side} margin ${String(margin)}`);
        }
      }
    }
  },
);
