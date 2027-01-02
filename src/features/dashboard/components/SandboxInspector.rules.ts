export const errors = {
  title: "Stop failure diagnostic and retry",
  story: "windows-dashboard-lifecycle--stop-failed",
  rule: "A failed stop must show the diagnostic on screen, including after resizing. A retry must leave one visible error and the sandbox running.",
} as const;

export const lifecycle = {
  title: "Sandbox lifecycle parity",
  story: "windows-dashboard--dashboard",
  rule: "After every start, stop or restart, the row and inspector must agree. Only stopped sandboxes offer removal; only running ones offer Stop and Restart. Announce the completed action and keep focus off Remove after Stop.",
} as const;

export const inspectorScroll = {
  title: "Inspector scroll reset on sandbox switch",
  story: "windows-dashboard--dashboard",
  rule: "When the desktop inspector is scrolled down, selecting a different sandbox resets its scroll container to the top.",
} as const;
