export const setup = {
  title: "Setup prerequisite gating",
  story: "windows-setup--install",
  rule: "Until the CLI is installed, visiting Sign in must explain the prerequisite and keep Sign in disabled. Returning to Install must preserve both installation actions.",
} as const;
