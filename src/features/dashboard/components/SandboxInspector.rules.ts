export const errors = {
  story: "windows-dashboard-lifecycle--stop-failed",
  components: ["feedback--notification", "feedback--error"],
  rule: "A failed stop must show the diagnostic on screen, including after resizing. A retry must leave one visible error and the sandbox running.",
} as const;

export const lifecycle = {
  story: "windows-dashboard--dashboard",
  components: [
    "identity--state-pill",
    "identity--sunrise",
    "feedback--notification",
    "actions--button",
  ],
  rule: "After every start, stop or restart, the row and inspector must agree. Only stopped sandboxes offer removal; only running ones offer Stop and Restart. Announce the completed action.",
} as const;
