import { always } from "../../test/properties/always.ts";

export const accessibleTips = always({
  id: "infotip-accessible",
  title: "Accessible information tips",
  rule: "Information tips have a named keyboard target. Their visual popup does not repeat the announcement.",
  components: ["feedback--information-tip"],
  selector: ".infotip-trigger",
  check: () => {
    const tips = [...document.querySelectorAll(".infotip-trigger")];
    const violations: { message: string; html?: string }[] = [];
    for (const tip of tips) {
      if (!tip.matches('[role="img"][tabindex="0"]') || !tip.getAttribute("aria-label")?.trim()) {
        violations.push({
          message: 'InfoTip trigger must have role="img", tabindex="0", and a non-empty aria-label.',
          html: tip.outerHTML.slice(0, 200),
        });
      }
    }
    for (const bubble of document.querySelectorAll('.infotip-bubble:not([aria-hidden="true"])')) {
      violations.push({
        message: 'InfoTip visual popup must set aria-hidden="true" to avoid duplicate announcements.',
        html: bubble.outerHTML.slice(0, 200),
      });
    }
    return { checked: tips.length, violations };
  },
});
