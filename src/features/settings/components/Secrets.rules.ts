export const disabled = {
  story: "windows-settings-credentials--saving-secret",
  components: ["selection--combobox"],
  rule: "While a secret is saving, pointer and keyboard attempts cannot open either disabled dropdown or change its value.",
} as const;

export const focus = {
  story: "windows-settings--add-secret",
  components: ["selection--combobox", "inputs--secret"],
  rule: "Tab, Shift+Tab and programmatic focus attempts cannot reach background controls while Add secret is open.",
} as const;

export const secrets = {
  story: "windows-settings--add-secret",
  components: ["inputs--secret", "selection--combobox"],
  rule: "Escape closes the scope suggestions before the dialog. New values start masked; toggling visibility preserves the exact draft. Closing and reopening discards the value and resets masking.",
} as const;

export const suggestions = {
  story: "windows-settings--add-secret",
  components: ["selection--combobox"],
  rule: "At compact and desktop sizes a missing scope shows a disabled hint, never a keyboard selection. Editing back to a match and pressing Enter selects the scope without closing the dialog.",
} as const;
