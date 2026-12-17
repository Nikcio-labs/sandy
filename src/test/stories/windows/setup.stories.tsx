import type { Meta } from "@storybook/react-vite";
import App from "../../../App";
import { screen } from "./screen";

export default {
  title: "Windows/Setup",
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
