import { invalid, valid } from "../lib/validation";
import { select } from "../../test/stories/specimen";

export const anchoredMenuPlacement =
  "The popup portals to the nearest dialog or document.body, prefers below, flips above when space is tight, clamps 8px from viewport edges, and repositions on capture-phase scroll and resize.";

export const validationStates = [
  "Labels name the field even when visually hidden. Help and validation feedback connect to the control through aria-describedby.",
  "Validators run after the first edit or blur; prefilled fields stay neutral until then unless showValidation is set (for example after a submit attempt).",
  "A caller-provided validation object displays immediately regardless of touched state.",
  "Invalid fields get a red border, aria-invalid, and a role=alert message; valid fields get a green border and only render role=status feedback when the validation supplies a message.",
  "Shared checks: CLI names start with a letter or number and allow dots, underscores, and hyphens; ports are 1–65535; URLs are complete http/https URLs without credentials; kit values must match the provider's whole-value pattern; required values cannot be blank while optional blanks can stay neutral. Settings JSON values must parse to an object or array.",
] as const;
export const field = {
  disabled: false,
  readOnly: false,
  showValidation: false,
  help: "",
  placeholder: "",
};
export const feedback = select("neutral", "invalid", "valid");
export function validation(state: string) {
  if (state === "invalid") return invalid("Choose a valid option.");
  if (state === "valid") return valid("Selection accepted.");
}
