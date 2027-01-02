import { always } from "../../test/properties/always.ts";

export const activeOption = always({
  id: "dropdown-active-option",
  title: "Expanded dropdown listbox and highlight",
  rule: "An expanded dropdown owns a visible listbox. The keyboard highlight must refer to an option in that list.",
  components: ["selection--combobox", "selection--select"],
  selector: '[role="combobox"][aria-expanded="true"]',
  check: () => {
    const fields = [...document.querySelectorAll('[role="combobox"][aria-expanded="true"]')];
    const violations: { message: string; html?: string }[] = [];
    for (const field of fields) {
      const list = document.getElementById(field.getAttribute("aria-controls") ?? "");
      const active = field.getAttribute("aria-activedescendant");
      const option = active ? document.getElementById(active) : null;
      if (
        !list?.matches('[role="listbox"]') ||
        !list.checkVisibility() ||
        (active && (!option?.matches('[role="option"]') || !list.contains(option)))
      ) {
        violations.push({
          message: "Expanded combobox is missing a visible listbox or valid active option.",
          html: field.outerHTML.slice(0, 200),
        });
        continue;
      }
      const hint = list.querySelector(".select-empty,.comboboxempty");
      if (
        hint &&
        (option === hint || !hint.matches('[aria-disabled="true"][aria-selected="false"]'))
      ) {
        violations.push({
          message: "Empty-state hint inside listbox must not be selectable.",
          html: hint.outerHTML.slice(0, 200),
        });
      }
    }
    return { checked: fields.length, violations };
  },
});

export const anchoredMenuBounds = always({
  id: "anchored-menu-bounds",
  title: "Anchored menu bounds, trigger visibility, and tab order",
  rule: "Fixed popups and autocomplete lists must stay inside the viewport, keep their trigger visible while open, exclude combobox listboxes from sequential Tab order, and wire YAML autocomplete ARIA references.",
  components: ["selection--combobox", "selection--select", "actions--button"],
  selector: ".comboboxlist-fixed,.select-list-fixed,.open-menu,.yaml-completions,.comboboxlist",
  check: () => {
    const violations: { message: string; html?: string }[] = [];
    const visible = (element: Element) => {
      if (!element.checkVisibility({ visibilityProperty: true })) return false;
      const rect = element.getBoundingClientRect();
      return rect.width > 0 && rect.height > 0;
    };
    const triggerVisible = (trigger: Element) => {
      const rect = trigger.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return false;
      let left = 0;
      let top = 0;
      let right = window.innerWidth;
      let bottom = window.innerHeight;
      const dialog = trigger.closest("dialog");
      for (let node: Element | null = trigger.parentElement; node; node = node.parentElement) {
        const style = getComputedStyle(node);
        const clipsX = style.overflowX !== "visible";
        const clipsY = style.overflowY !== "visible";
        if (clipsX || clipsY) {
          const box = node.getBoundingClientRect();
          if (clipsX) {
            left = Math.max(left, box.left);
            right = Math.min(right, box.right);
          }
          if (clipsY) {
            top = Math.max(top, box.top);
            bottom = Math.min(bottom, box.bottom);
          }
        }
        if (node === dialog) {
          const box = node.getBoundingClientRect();
          left = Math.max(left, box.left);
          right = Math.min(right, box.right);
          top = Math.max(top, box.top);
          bottom = Math.min(bottom, box.bottom);
          break;
        }
      }
      if (right <= left || bottom <= top) return false;
      return rect.right > left && rect.left < right && rect.bottom > top && rect.top < bottom;
    };

    const inGallery = Boolean(document.querySelector(".sample"));
    let checked = 0;

    for (const list of document.querySelectorAll<HTMLElement>(".comboboxlist")) {
      if (!visible(list)) continue;
      checked += 1;
      if (list.tabIndex !== -1) {
        violations.push({
          message: `Combobox listbox must set tabIndex={-1}, found ${list.tabIndex}.`,
          html: list.outerHTML.slice(0, 200),
        });
      }
    }

    for (const menu of document.querySelectorAll<HTMLElement>(
      ".comboboxlist-fixed,.select-list-fixed,.open-menu,.yaml-completions",
    )) {
      if (!visible(menu)) continue;
      const style = getComputedStyle(menu);
      if (style.position !== "fixed") continue;
      checked += 1;
      const rect = menu.getBoundingClientRect();
      if (
        rect.left < -1 ||
        rect.top < -1 ||
        rect.right > window.innerWidth + 1 ||
        rect.bottom > window.innerHeight + 1
      ) {
        violations.push({
          message: `Anchored menu extends outside viewport (${Math.round(rect.left)},${Math.round(rect.top)}..${Math.round(rect.right)},${Math.round(rect.bottom)} vs ${window.innerWidth}×${window.innerHeight}).`,
          html: menu.outerHTML.slice(0, 200),
        });
      }

      if (menu.classList.contains("yaml-completions")) {
        const input = document.querySelector<HTMLTextAreaElement>(".yaml-input");
        const listbox = menu.querySelector<HTMLElement>('[role="listbox"]');
        const controls = input?.getAttribute("aria-controls");
        const activeId = input?.getAttribute("aria-activedescendant");
        const activeOption = activeId ? document.getElementById(activeId) : null;
        if (
          !input ||
          !listbox ||
          controls !== listbox.id ||
          !activeOption ||
          !activeOption.matches('[role="option"]') ||
          !listbox.contains(activeOption)
        ) {
          violations.push({
            message: "YAML autocomplete popup must be wired to .yaml-input via aria-controls and aria-activedescendant.",
            html: menu.outerHTML.slice(0, 200),
          });
        }
        continue;
      }

      if (inGallery) continue;
      let trigger: Element | null = null;
      if (menu.id) {
        trigger = document.querySelector(`[aria-expanded="true"][aria-controls="${CSS.escape(menu.id)}"]`);
      } else if (menu.classList.contains("open-menu")) {
        trigger = document.querySelector('.open-options[aria-expanded="true"]');
      }
      if (trigger && !triggerVisible(trigger)) {
        violations.push({
          message: "Anchored menu stayed open after its trigger scrolled out of view.",
          html: trigger.outerHTML.slice(0, 200),
        });
      }
    }

    return { checked, violations };
  },
});
