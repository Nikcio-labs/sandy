import { always } from "../../test/properties/always.ts";

export const maxNotifications = always(
  "At most one notification is visible. A new message replaces the previous one.",
  ["feedback--notification"],
  () => {
    const visible = [...document.querySelectorAll(".toast")].filter((toast) =>
      toast.checkVisibility({ visibilityProperty: true }),
    );
    if (visible.length > 1) throw new Error(`Found ${visible.length} notifications.`);
  },
);

export const announcedNotifications = always(
  "An error notification is an alert. A success notification is a status. Both have a named dismiss action.",
  ["feedback--notification"],
  () => {
    for (const toast of document.querySelectorAll(".toast")) {
      const expected = toast.classList.contains("error") ? "alert" : "status";
      if (
        toast.getAttribute("role") !== expected ||
        !toast.querySelector('button[aria-label="Dismiss notification"]')
      ) {
        throw new Error(`Invalid ${expected}: ${toast.textContent}`);
      }
    }
  },
);
