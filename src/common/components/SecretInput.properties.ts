import { always } from "../../test/properties/always.ts";

export const secretVisibility = always({
  id: "secret-visibility-toggle",
  title: "Secret reveal button synchronization",
  rule: "A masked secret offers Show value. An exposed draft offers Hide value. Disabling the input also disables reveal.",
  components: ["inputs--secret"],
  selector: ".secret-input",
  check: () => {
    const inputs = [...document.querySelectorAll<HTMLInputElement>(".secret-input input")];
    const violations: { message: string; html?: string }[] = [];
    for (const input of inputs) {
      const toggle = input.parentElement?.querySelector<HTMLButtonElement>(".secret-toggle");
      const shown = input.type === "text";
      if (
        toggle?.getAttribute("aria-label") !== (shown ? "Hide value" : "Show value") ||
        toggle.getAttribute("aria-pressed") !== String(shown) ||
        input.disabled !== toggle.disabled
      ) {
        violations.push({
          message: "Secret visibility toggle label, aria-pressed, or disabled state disagrees with its input.",
          html: (input.parentElement ?? input).outerHTML.slice(0, 200),
        });
      }
    }
    return { checked: inputs.length, violations };
  },
});
