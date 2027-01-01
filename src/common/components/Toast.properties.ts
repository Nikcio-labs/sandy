import { always } from "../../test/properties/always.ts";

export const maxNotifications = always({
  id: "toast-single-visible",
  title: "At most one visible notification",
  rule: "At most one notification is visible. A new message replaces the previous one.",
  components: ["feedback--notification"],
  selector: ".toast",
  check: () => {
    const visibleToasts = (root: ParentNode) =>
      [...root.querySelectorAll(".toast")].filter((toast) =>
        toast.checkVisibility({ visibilityProperty: true }),
      );
    const violations: { message: string; html?: string }[] = [];
    // Component galleries render one independent notification per Playground/Example card.
    const gallery = document.querySelector(".sample");
    if (gallery) {
      const scopes = [...gallery.querySelectorAll(".sample-playground, .sample-example, .toasts")];
      let checked = 0;
      for (const scope of scopes) {
        const visible = visibleToasts(scope);
        checked += visible.length;
        if (visible.length > 1) {
          violations.push({
            message: `Found ${visible.length} visible notifications in the same surface.`,
            html: visible[1].outerHTML.slice(0, 200),
          });
        }
      }
      return { checked, violations };
    }
    const visible = visibleToasts(document);
    if (visible.length > 1) {
      violations.push({
        message: `Found ${visible.length} visible notifications at once.`,
        html: visible[1].outerHTML.slice(0, 200),
      });
    }
    return { checked: visible.length, violations };
  },
});

export const announcedNotifications = always({
  id: "toast-announcement",
  title: "Notification live region and dismiss button",
  rule: "An error notification is an alert. A success notification is a status. Both have a named dismiss action.",
  components: ["feedback--notification"],
  selector: ".toast",
  check: () => {
    const toasts = [...document.querySelectorAll(".toast")];
    const violations: { message: string; html?: string }[] = [];
    for (const toast of toasts) {
      const expected = toast.classList.contains("error") ? "alert" : "status";
      if (
        toast.getAttribute("role") !== expected ||
        !toast.querySelector('button[aria-label="Dismiss notification"]')
      ) {
        violations.push({
          message: `Expected role="${expected}" and a button labeled "Dismiss notification".`,
          html: toast.outerHTML.slice(0, 200),
        });
      }
    }
    return { checked: toasts.length, violations };
  },
});
