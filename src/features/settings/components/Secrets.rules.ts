export const disabled = {
  title: "Disabled secret dropdowns while saving",
  story: "windows-settings-credentials--saving-secret",
  rule: "While a secret is saving, pointer and keyboard attempts cannot open either disabled dropdown or change its value.",
} as const;

export const focus = {
  title: "Add secret dialog focus containment",
  story: "windows-settings--add-secret",
  rule: "Tab, Shift+Tab and programmatic focus attempts cannot reach background controls while Add secret is open.",
} as const;

export const secrets = {
  title: "Secret masking and Escape layering",
  story: "windows-settings--add-secret",
  rule: "Escape closes the scope suggestions before the dialog. New values start masked; toggling visibility preserves the exact draft. Closing and reopening discards the value and resets masking.",
} as const;

export const suggestions = {
  title: "Scope suggestions and empty hints",
  story: "windows-settings--add-secret",
  rule: "At compact and desktop sizes a missing scope shows a disabled hint, never a keyboard selection. Editing back to a match and pressing Enter selects the scope without closing the dialog.",
} as const;
