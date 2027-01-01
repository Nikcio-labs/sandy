// Only data crosses into Storybook. The Node runner requires a matching check for each key.
const journeys = {
  setup: {
    story: "windows-setup--install",
    components: ["actions--button"],
    rule: "Until the CLI is installed, visiting Sign in must explain the prerequisite and keep Sign in disabled. Returning to Install must preserve both installation actions.",
  },
  search: {
    story: "windows-dashboard--dashboard",
    components: ["inputs--search"],
    rule: "After each search edit, show exactly the sandboxes matching the trimmed, case-insensitive name, agent or workspace query. Clearing restores both rows.",
  },
  lifecycle: {
    story: "windows-dashboard--dashboard",
    components: [
      "identity--state-pill",
      "identity--sunrise",
      "feedback--notification",
      "actions--button",
    ],
    rule: "After every start, stop or restart, the row and inspector must agree. Only stopped sandboxes offer removal; only running ones offer Stop and Restart. Announce the completed action.",
  },
  names: {
    story: "windows-create--project-details",
    components: ["inputs--text"],
    rule: "The name field caps input at 128 characters. With no workspace, both save actions require an ASCII letter or digit first, followed by letters, digits, dots, underscores or hyphens. Invalid edits identify the field.",
  },
  connection: {
    story: "windows-connect--editor",
    components: ["actions--button", "feedback--notification"],
    rule: "Only OpenCode Desktop opens SSH instructions. Done, Close and Escape return to the dashboard. Terminal and VS Code report a direct launch. The inspector remembers the last choice.",
  },
  deletion: {
    story: "windows-templates--templates",
    components: ["layout--detail-pane", "actions--button"],
    rule: "Cancelling a deletion keeps the selected template available. Confirming removes only that template, and never removes an existing sandbox.",
  },
  servers: {
    story: "windows-mcp-servers--saved",
    components: ["inputs--search", "identity--badge"],
    rule: "Filtering saved servers by name or status shows only matches. Clearing restores all registrations, including those still needing sign-in.",
  },
  secrets: {
    story: "windows-settings--add-secret",
    components: ["inputs--secret", "selection--combobox", "selection--open-combobox"],
    rule: "Escape closes the scope suggestions before the dialog. New values start masked; toggling visibility preserves the exact draft. Closing and reopening discards the value and resets masking.",
  },
  suggestions: {
    story: "windows-settings--add-secret",
    components: ["selection--combobox", "selection--open-combobox", "selection--no-suggestions"],
    rule: "At compact and desktop sizes a missing scope shows a disabled hint, never a keyboard selection. Editing back to a match and pressing Enter selects the scope without closing the dialog.",
  },
  tools: {
    story: "windows-create--agents",
    components: ["selection--choice-cards", "selection--select", "selection--open-select"],
    rule: "Tool cards toggle independently. Opening the Node.js version list and cancelling with Escape must preserve the selected tools and version.",
  },
  updates: {
    story: "windows-updates--update",
    components: ["feedback--progress", "actions--button"],
    rule: "Reading and closing release notes or dismissing and rechecking an offer must leave the same version available with no stray dialog. Downloading then offers Restart now.",
  },
  disabled: {
    story: "windows-settings-credentials--saving-secret",
    components: ["selection--combobox", "selection--open-combobox"],
    rule: "While a secret is saving, pointer and keyboard attempts cannot open either disabled dropdown or change its value.",
  },
  errors: {
    story: "windows-dashboard-lifecycle--stop-failed",
    components: ["feedback--notification", "feedback--error"],
    rule: "A failed stop must show the diagnostic on screen, including after resizing. A retry must leave one visible error and the sandbox running.",
  },
  focus: {
    story: "windows-settings--add-secret",
    components: ["selection--combobox", "inputs--secret"],
    rule: "Tab, Shift+Tab and programmatic focus attempts cannot reach background controls while Add secret is open.",
  },
} as const;

function explore(entry: keyof typeof journeys) {
  return {
    story: journeys[entry].story,
    components: [] as string[],
    rule: "After each generated click, edit, hover, keypress, scroll or resize, Sandy must remain visible and every UI invariant must still hold.",
  };
}
const exploration = {
  fuzzSetup: explore("setup"),
  fuzzDashboard: explore("lifecycle"),
  fuzzCreate: explore("names"),
  fuzzConnect: explore("connection"),
  fuzzTemplates: explore("deletion"),
  fuzzServers: explore("servers"),
  fuzzSettings: explore("secrets"),
  fuzzUpdates: explore("updates"),
};
export const properties = { ...journeys, ...exploration };

export type Property = keyof typeof properties;

export const propertyKeys = Object.keys(properties) as Property[];
export const providerId = "sandy/properties";
export const statusId = (key: Property) => `${providerId}/${key}`;

// A feature's Docs page and its nested flows share the same checks, including cases starting inside a flow.
export function windowProperties(id: string) {
  const section = id.split("--")[0];
  const feature = Object.values(exploration)
    .map(({ story }) => story.split("--")[0])
    .find((root) => section === root || section.startsWith(`${root}-`));
  return propertyKeys.filter((key) => {
    const group = properties[key].story.split("--")[0];
    return feature && (group === feature || group.startsWith(`${feature}-`));
  });
}

export function relatedProperties(id: string) {
  if (id.startsWith("windows-")) return windowProperties(id);
  return propertyKeys.filter((key) => {
    const { story, components } = properties[key];
    return story === id || components.some((slug) => id === `components-${slug}`);
  });
}
