import type { Meta } from "@storybook/react-vite";
import App from "../../../App";
import { screen } from "./screen";

export default {
  title: "Windows/Setup",
  component: App,
} satisfies Meta<typeof App>;

export const Install = {
  ...screen("setup", [], /Install the sbx CLI/),
  name: "Install CLI",
};
export const Login = {
  ...screen("login", [], /Sign in to Docker/),
  name: "Sign In",
};
export const SetupComplete = {
  ...screen("login", ["Sign in", "Finish setup"], /Start using Sandy/),
  name: "Setup Complete",
};
