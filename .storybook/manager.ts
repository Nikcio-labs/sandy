import { addons } from "storybook/manager-api";
import { sandyTheme } from "./theme";
import "./PropertiesPanel";

addons.setConfig({
  theme: sandyTheme,
});
