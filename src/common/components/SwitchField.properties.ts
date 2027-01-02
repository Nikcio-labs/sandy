import { always } from "../../test/properties/always.ts";

export const switchState = always({
  id: "switch-checked-state",
  title: "Switch checked state attribute",
  rule: "A switch announces its on/off state.",
  components: ["selection--switch"],
  selector: '[role="switch"]',
  check: () => {
    const switches = [...document.querySelectorAll('[role="switch"]')];
    const violations = switches
      .filter((control) => !control.matches('[aria-checked="true"],[aria-checked="false"]'))
      .map((control) => ({
        message: 'Switch control must declare aria-checked="true" or aria-checked="false".',
        html: control.outerHTML.slice(0, 200),
      }));
    return { checked: switches.length, violations };
  },
});
