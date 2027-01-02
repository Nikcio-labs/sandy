import { always } from "../../test/properties/always.ts";

export const selectionState = always({
  id: "option-card-selection",
  title: "Choice card selected state parity",
  rule: "A choice card’s selected styling follows its checked input.",
  components: ["selection--choice-cards"],
  selector: "label.option, label.tool-option",
  check: () => {
    const inputs = [
      ...document.querySelectorAll<HTMLInputElement>(
        "label.option > input, label.tool-option > input",
      ),
    ];
    const violations = inputs
      .filter((input) => input.checked !== input.parentElement?.classList.contains("selected"))
      .map((input) => ({
        message: `Choice card .selected class disagrees with input.checked (${String(input.checked)}).`,
        html: (input.parentElement ?? input).outerHTML.slice(0, 200),
      }));
    return { checked: inputs.length, violations };
  },
});
