export const setup = {
  title: "Setup prerequisite gating and double-click guard",
  story: "windows-setup--install",
  rule: "Until the CLI is installed, visiting Sign in must explain the prerequisite and keep Sign in disabled. Returning to Install must preserve both installation actions, and rapid double-clicks must not jump past a step.",
} as const;

export const pendingSignIn = {
  title: "Pending sign-in stays navigable",
  story: "windows-setup--signing-in",
  rule: "While Sign in is pending, Sign in stays disabled, while Step 1, Back, Decide later, and Set up later remain navigable. Leaving abandons the pending state cleanly.",
} as const;
