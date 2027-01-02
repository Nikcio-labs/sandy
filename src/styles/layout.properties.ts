import { always } from "../test/properties/always.ts";

export const evenSpacing = always({
  id: "even-spacing",
  title: "Even-pixel gaps and margins",
  rule: "Fixed gaps and positive margins use even pixels. Automatic alignment and negative optical offsets are independent of spacing.",
  components: [],
  check: () => {
    // Typed OM preserves auto margins; getComputedStyle returns their resolved, often fractional size.
    if (!Element.prototype.computedStyleMap) return { checked: 0, violations: [] };
    const violations: { message: string; html?: string; selector?: string }[] = [];
    let checked = 0;
    for (const element of document.querySelectorAll<HTMLElement>(
      "#root *,#storybook-root *,.sample *,.app *,.appdialog *,.select-list,.comboboxlist,.infotip-bubble",
    )) {
      if (!(element instanceof HTMLElement) || !element.checkVisibility()) continue;
      checked += 1;
      const style = element.computedStyleMap();
      for (const key of [
        "row-gap",
        "column-gap",
        "margin-top",
        "margin-bottom",
        "margin-left",
        "margin-right",
      ]) {
        const distance = style.get(key);
        if (
          distance instanceof CSSUnitValue &&
          distance.unit === "px" &&
          distance.value > 0 &&
          distance.value % 2 !== 0
        ) {
          violations.push({
            message: `${key} is ${String(distance)} (expected an even pixel value).`,
            html: element.outerHTML.slice(0, 200),
            selector: element.id ? `#${CSS.escape(element.id)}` : undefined,
          });
        }
      }
    }
    return { checked, violations };
  },
});

export const noHorizontalOverflow = always({
  id: "no-horizontal-overflow",
  title: "No horizontal overflow or overlapping headers",
  rule: "App windows, dialogs, and notifications must not overflow horizontally. Headers keep titles inside their bounds, and inspector state pills sit below the banner artwork.",
  components: [],
  check: () => {
    const violations: { message: string; html?: string }[] = [];
    let checked = 0;
    const isApp = Boolean(document.querySelector(".app,.setupwindow"));
    if (isApp) {
      checked += 1;
      if (document.documentElement.scrollWidth > window.innerWidth + 1) {
        violations.push({
          message: `Document overflows horizontally (${document.documentElement.scrollWidth}px > ${window.innerWidth}px).`,
        });
      }
    }
    for (const dialog of document.querySelectorAll<HTMLDialogElement>("dialog[open]")) {
      if (!dialog.checkVisibility()) continue;
      checked += 1;
      if (dialog.scrollWidth > dialog.clientWidth + 2) {
        violations.push({
          message: `Open dialog overflows horizontally (${dialog.scrollWidth}px > ${dialog.clientWidth}px).`,
          html: dialog.outerHTML.slice(0, 200),
        });
      }
    }
    for (const toast of document.querySelectorAll<HTMLElement>(".toast")) {
      if (!toast.checkVisibility({ visibilityProperty: true })) continue;
      checked += 1;
      const rect = toast.getBoundingClientRect();
      if (
        rect.left < -1 ||
        rect.right > window.innerWidth + 1 ||
        toast.scrollWidth > toast.clientWidth + 2
      ) {
        violations.push({
          message: `Toast overflows horizontally or leaves viewport (${Math.round(rect.left)}..${Math.round(rect.right)} vs ${window.innerWidth}, scroll ${toast.scrollWidth}/${toast.clientWidth}).`,
          html: toast.outerHTML.slice(0, 200),
        });
      }
    }
    for (const header of document.querySelectorAll<HTMLElement>(".pagehead,.panehead,.inshead")) {
      if (!header.checkVisibility()) continue;
      const title = header.querySelector<HTMLElement>("h1,h2,.pane-title");
      if (!title || !title.checkVisibility()) continue;
      checked += 1;
      const headerRect = header.getBoundingClientRect();
      const titleRect = title.getBoundingClientRect();
      if (titleRect.right > headerRect.right + 2) {
        violations.push({
          message: `Header title protrudes past right edge (${Math.round(titleRect.right)}px > ${Math.round(headerRect.right)}px).`,
          html: title.outerHTML.slice(0, 200),
        });
      }
    }
    for (const inspector of document.querySelectorAll<HTMLElement>(".inspector")) {
      if (!inspector.checkVisibility()) continue;
      const dunes = inspector.querySelector<HTMLElement>(".dunes");
      const pill = inspector.querySelector<HTMLElement>(".inshead .pill");
      if (!dunes || !pill || !dunes.checkVisibility() || !pill.checkVisibility()) continue;
      checked += 1;
      const dunesRect = dunes.getBoundingClientRect();
      const pillRect = pill.getBoundingClientRect();
      if (pillRect.top < dunesRect.bottom - 1) {
        violations.push({
          message: `Inspector state pill overlaps banner artwork (${Math.round(pillRect.top)}px < ${Math.round(dunesRect.bottom)}px).`,
          html: pill.outerHTML.slice(0, 200),
        });
      }
    }
    return { checked, violations };
  },
});
