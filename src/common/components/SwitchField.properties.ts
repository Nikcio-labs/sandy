import { always } from "../../test/properties/always.ts";

export const switchState = always(
  "A switch announces its on/off state.",
  ["selection--switch"],
  () => {
    if (document.querySelector('[role="switch"]:not([aria-checked="true"],[aria-checked="false"])'))
      throw new Error("Switch without a checked state.");
  },
);
