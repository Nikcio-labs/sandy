import type { Meta } from "@storybook/react-vite";
import App from "../../../App";
import { fail, pending, screen } from "../../../test/stories/screen";

export default {
  title: "Windows/Setup",
  tags: ["autodocs"],
  component: App,
  parameters: {
    docs: {
      description: {
        component:
          "First-run setup window for installing the sbx CLI, signing in to Docker, and completing setup.",
      },
    },
  },
} satisfies Meta<typeof App>;

export const Install = {
  ...screen(
    "setup",
    [],
    /Install the sbx CLI/,
    undefined,
    "Setup window on the Install sbx step with the CLI missing, showing the installer launch and Check install actions.",
  ),
  name: "Install CLI",
};
export const Login = {
  ...screen(
    "login",
    [],
    /Sign in to Docker/,
    undefined,
    "Setup window at the Sign in to Docker step with the CLI already installed and the earlier step complete.",
  ),
  name: "Sign In",
};
export const SetupComplete = {
  ...screen(
    "login",
    ["Sign in", "Finish setup"],
    /Start using Sandy/,
    undefined,
    "Finished setup summary after signing in, showing that setup is complete and offering Start using Sandy.",
  ),
  name: "Setup Complete",
};

export const InstallerOpened = screen(
  "setup",
  ["Install sbx"],
  /Reopen install/,
  undefined,
  "Opening the installer leaves verification to Check install.",
);
export const Installed = screen(
  "setup",
  ["Install sbx", "Check install"],
  /Continue/,
  undefined,
  "After verification the wizard can continue to sign-in.",
);
export const MissingPrerequisite = screen(
  "setup",
  ["Step 2: Sign in"],
  /Install the CLI in step 1/,
  undefined,
  "Sign-in stays unavailable until the CLI is installed.",
);
export const SigningIn = screen(
  "login",
  ["Sign in"],
  /Sign in to Docker/,
  pending("login"),
  "Sign-in in progress disables repeat submissions while keeping navigation and defer controls available.",
);
export const SignInFailed = screen(
  "login",
  ["Sign in"],
  /View error details/,
  fail("login", "The sign-in window closed."),
  "A failed sign-in retains the diagnostic and offers retry.",
);
export const SshFailed = screen(
  "login",
  ["Sign in"],
  /SSH setup couldn’t finish/,
  fail("setup_ssh", "SSH setup unavailable."),
  "SSH configuration can be retried outside the wizard after a successful sign-in.",
);
export const Deferred = screen(
  "login",
  ["Decide later"],
  /1 step left for later/,
  undefined,
  "Deferred sign-in leaves an incomplete summary and a route to the main window.",
);
export const DashboardHandoff = screen(
  "login",
  ["Sign in", "Finish setup", "Start using Sandy"],
  /Your sandboxes/,
  undefined,
  "Entering Sandy after sign-in preserves the completed setup check.",
  "setup",
);
