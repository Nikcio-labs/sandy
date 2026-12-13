import type { Meta } from "@storybook/react-vite";
import App from "../../../App";
import { screen } from "./screen";

export default {
  title: "Windows/Updates",
  component: App,
} satisfies Meta<typeof App>;

export const Update = {
  ...screen("update", ["Settings"], /Download update/),
  name: "Update Available",
};
export const Changelog = screen("update", ["Settings", "See changes"], /Faster sandbox refreshes/);
