export const deletion = {
  title: "Template deletion isolation and focus return",
  story: "windows-templates--templates",
  rule: "Cancelling a deletion keeps the selected template available and returns focus to Delete. Confirming removes only that template, focuses a surviving row or search, and never removes an existing sandbox.",
} as const;

export const templateNavigation = {
  title: "Template pane return focus and scroll",
  story: "windows-templates--templates",
  rule: "Returning from Launch, Create, or Edit restores keyboard focus to the originating template row, detail heading, or trigger rather than dropping it onto the page body.",
} as const;
