import { always } from "../../test/properties/always.ts";

export const splashStatus = always({
  id: "splash-status",
  title: "Boot splash status announcement",
  rule: "The splash announces a single polite status. Its artwork and sheen are decorative.",
  components: ["layout--splash"],
  selector: ".splash-stage",
  check: () => {
    const stages = [...document.querySelectorAll(".splash-stage")];
    const violations = stages
      .filter(
        (stage) =>
          !stage.closest('[role="status"][aria-live="polite"]') ||
          !stage.querySelector(".splash-status")?.textContent?.trim() ||
          stage.querySelectorAll(':is(.splash-art,.splash-sheen)[aria-hidden="true"]').length !== 2,
      )
      .map((stage) => ({
        message: "Splash stage must be inside a polite status region with non-empty status text and decorative artwork.",
        html: stage.outerHTML.slice(0, 200),
      }));
    return { checked: stages.length, violations };
  },
});
