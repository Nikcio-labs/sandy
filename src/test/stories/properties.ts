// Only data crosses into Storybook. The Node runner requires a matching check for each key.
export const properties = {
  setup: {
    story: "windows-setup--install",
    components: ["buttons"],
    rule: "Until the CLI is installed, visiting Sign in must explain the prerequisite and keep Sign in disabled. Returning to Install must preserve both installation actions.",
  },
  search: {
    story: "windows-dashboard--dashboard",
    components: ["search", "page-heading"],
    rule: "After each search edit, show exactly the sandboxes matching the trimmed, case-insensitive name, agent or workspace query. Clearing restores both rows.",
  },
  lifecycle: {
    story: "windows-dashboard--dashboard",
    components: ["state-pills", "sandbox-sunrise", "notifications", "buttons"],
    rule: "After every start, stop or restart, the row and inspector must agree. Only stopped sandboxes offer removal; only running ones offer Stop and Restart. Announce the completed action.",
  },
  names: {
    story: "windows-create--project-details",
    components: ["fields", "validation-states"],
    rule: "The name field caps input at 128 characters. With no workspace, both save actions require an ASCII letter or digit first, followed by letters, digits, dots, underscores or hyphens. Invalid edits identify the field.",
  },
  connection: {
    story: "windows-connect--editor",
    components: ["buttons", "notifications"],
    rule: "Only OpenCode Desktop opens SSH instructions. Done, Close and Escape return to the dashboard. Terminal and VS Code report a direct launch. The inspector remembers the last choice.",
  },
  deletion: {
    story: "windows-templates--templates",
    components: ["detail-pane", "buttons"],
    rule: "Cancelling a deletion keeps the selected template available. Confirming removes only that template, and never removes an existing sandbox.",
  },
  servers: {
    story: "windows-mcp-servers--saved",
    components: ["search", "badges"],
    rule: "Filtering saved servers by name or status shows only matches. Clearing restores all registrations, including those still needing sign-in.",
  },
  secrets: {
    story: "windows-settings--add-secret",
    components: ["fields", "scope-combobox", "open-combobox"],
    rule: "Escape closes the scope suggestions before the dialog. New values start masked; toggling visibility preserves the exact draft. Closing and reopening discards the value and resets masking.",
  },
  suggestions: {
    story: "windows-settings--add-secret",
    components: ["scope-combobox", "open-combobox", "no-suggestions"],
    rule: "At compact and desktop sizes a missing scope shows a disabled hint, never a keyboard selection. Editing back to a match and pressing Enter selects the scope without closing the dialog.",
  },
  tools: {
    story: "windows-create--agents",
    components: ["choice-cards", "open-select"],
    rule: "Tool cards toggle independently. Opening the Node.js version list and cancelling with Escape must preserve the selected tools and version.",
  },
  updates: {
    story: "windows-updates--update",
    components: ["progress", "buttons"],
    rule: "Reading and closing release notes or dismissing and rechecking an offer must leave the same version available with no stray dialog. Downloading then offers Restart now.",
  },
} as const;

export type Property = keyof typeof properties;
