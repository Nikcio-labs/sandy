import { always } from "../../test/properties/always.ts";

export const paneNavigation = always({
  id: "pane-navigation",
  title: "Pane heading focus and back action",
  rule: "Pane headings accept focus and name the way back.",
  components: ["layout--pane-header", "layout--detail-pane"],
  selector: ".panehead",
  check: () => {
    const headers = [...document.querySelectorAll(".panehead")];
    const violations = headers
      .filter(
        (header) =>
          !header.querySelector('.pane-title[tabindex="-1"]') ||
          !header.querySelector('.pane-back[aria-label^="Back to "]'),
      )
      .map((header) => ({
        message: 'Pane header requires .pane-title[tabindex="-1"] and .pane-back[aria-label^="Back to "].',
        html: header.outerHTML.slice(0, 200),
      }));
    return { checked: headers.length, violations };
  },
});

export const paneMotion = always({
  id: "pane-motion",
  title: "Shared pane slide-in transition",
  rule: "Every routed pane must use the shared pane shell with an opacity and transform entrance transition.",
  components: ["layout--detail-pane"],
  selector: ".pane",
  check: () => {
    const panes = [...document.querySelectorAll<HTMLElement>(".pane")].filter((el) =>
      el.checkVisibility(),
    );
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      return { checked: panes.length, violations: [] };
    }
    const paused = Boolean(document.querySelector("style[data-storybook-pause-transitions]"));
    const violations: { message: string; html?: string }[] = [];
    for (const pane of panes) {
      const style = getComputedStyle(pane);
      const props = style.transitionProperty.split(",").map((item) => item.trim());
      const durations = style.transitionDuration.split(",").map((item) => parseFloat(item));
      const hasOpacity = props.includes("opacity");
      const hasMove = props.includes("translate") || props.includes("transform");
      const hasDuration =
        paused || durations.some((duration) => Number.isFinite(duration) && duration > 0);
      if (pane.dataset.slot !== "pane" || !hasOpacity || !hasMove || !hasDuration) {
        violations.push({
          message: `Pane must use data-slot="pane" with a positive opacity and translate transition (got slot=${pane.dataset.slot ?? "none"}, property=${style.transitionProperty}, duration=${style.transitionDuration}).`,
          html: pane.outerHTML.slice(0, 200),
        });
      }
    }
    return { checked: panes.length, violations };
  },
});
