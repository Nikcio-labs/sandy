export const deletion = {
  story: "windows-templates--templates",
  components: ["layout--detail-pane", "actions--button"],
  rule: "Cancelling a deletion keeps the selected template available. Confirming removes only that template, and never removes an existing sandbox.",
} as const;
