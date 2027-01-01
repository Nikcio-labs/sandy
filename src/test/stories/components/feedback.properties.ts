import { always } from "../../properties/always.ts";

export const statusSlot = always(
  "A status strip reserves 36 px even when empty. A message is a live status and truncated details retain the full text.",
  ["feedback--status-strip"],
  () => {
    for (const slot of document.querySelectorAll(".status-slot")) {
      const strip = slot.querySelector(".status-strip");
      const detail = strip?.querySelector(".status-detail");
      if (slot.checkVisibility() && getComputedStyle(slot).height !== "36px")
        throw new Error(`Status slot height: ${getComputedStyle(slot).height}`);
      if (strip && strip.getAttribute("role") !== "status")
        throw new Error("Unannounced status strip.");
      if (detail && detail.getAttribute("title") !== detail.textContent)
        throw new Error("Incomplete status detail.");
    }
  },
);

export const accessibleTips = always(
  "Information tips have a named keyboard target. Their visual popup does not repeat the announcement.",
  ["feedback--information-tip", "selection--choice-cards"],
  () => {
    for (const tip of document.querySelectorAll(".infotip-trigger")) {
      if (!tip.matches('[role="img"][tabindex="0"]') || !tip.getAttribute("aria-label")?.trim())
        throw new Error("Inaccessible information tip.");
    }
    if (document.querySelector('.infotip-bubble:not([aria-hidden="true"])'))
      throw new Error("Duplicate tip announcement.");
  },
);

export const progressRange = always(
  "Progress is named and its value is between zero and the declared maximum.",
  ["feedback--progress"],
  () => {
    for (const bar of document.querySelectorAll('progress,[role="progressbar"]')) {
      const value = Number(bar.getAttribute("value") ?? bar.getAttribute("aria-valuenow"));
      const max = Number(bar.getAttribute("max") ?? bar.getAttribute("aria-valuemax") ?? 100);
      if (
        !bar.getAttribute("aria-label") ||
        !Number.isFinite(value) ||
        !Number.isFinite(max) ||
        max <= 0 ||
        value < 0 ||
        value > max
      )
        throw new Error(`Invalid progress: ${bar.outerHTML}`);
    }
  },
);

export const launchLog = always(
  "Every launch console has a named, keyboard-focusable log. A phase line is a status.",
  ["feedback--console"],
  () => {
    for (const console of document.querySelectorAll(".launch-console")) {
      if (
        !console.querySelector('[role="log"][aria-label][tabindex="0"]') ||
        console.querySelector('.statusline:not([role="status"])')
      )
        throw new Error("Missing accessible log or phase status.");
    }
  },
);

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

export const visibleErrors = always(
  "An error in the active surface must have visible, nonempty feedback. An invalid field must reference its explanation.",
  [
    "feedback--error",
    "feedback--status-strip",
    "feedback--notification",
    "inputs--text",
    "inputs--path",
    "inputs--secret",
    "inputs--text-area",
    "selection--select",
    "selection--combobox",
    "selection--checkbox",
    "selection--radio",
  ],
  () => {
    const root =
      document.querySelector('dialog:modal,[role="dialog"][aria-modal="true"]') ?? document.body;
    for (const error of root.querySelectorAll(
      '[role="alert"],.inline-error,.banner.error,.status-strip.error,.setting-error',
    )) {
      if (error.closest('[hidden],[inert],dialog:not([open]),[aria-hidden="true"]')) continue;
      const rect = error.getBoundingClientRect();
      if (
        !error.textContent?.trim() ||
        !error.checkVisibility({ visibilityProperty: true }) ||
        !rect.width ||
        !rect.height
      ) {
        throw new Error(`Hidden or empty error: ${error.outerHTML.slice(0, 200)}`);
      }
      if (
        error.matches(".toasts .toast.error") &&
        (rect.top >= innerHeight || rect.left >= innerWidth || rect.bottom <= 0 || rect.right <= 0)
      )
        throw new Error("Error notification outside the viewport.");
    }
    for (const field of root.querySelectorAll('[aria-invalid="true"]')) {
      if (!field.checkVisibility() || !field.closest(".field,.check,.combobox")) continue;
      const ids = field.getAttribute("aria-describedby")?.split(/\s+/) ?? [];
      if (!ids.some((id) => document.getElementById(id)?.matches('[role="alert"]')))
        throw new Error(`Missing validation message: ${field.outerHTML.slice(0, 200)}`);
    }
  },
);
