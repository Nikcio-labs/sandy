export const deletion = {
  title: "Template deletion isolation",
  story: "windows-templates--templates",
  rule: "Cancelling a deletion keeps the selected template available. Confirming removes only that template, and never removes an existing sandbox.",
} as const;
