export const setup = {
  story: "windows-setup--install",
  components: ["actions--button"],
  rule: "Until the CLI is installed, visiting Sign in must explain the prerequisite and keep Sign in disabled. Returning to Install must preserve both installation actions.",
} as const;
