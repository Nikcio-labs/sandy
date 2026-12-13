import { addons } from "storybook/manager-api";
import { create } from "storybook/theming";

addons.setConfig({
  theme: create({
    base: "light",
    brandTitle: "Sandy",
    brandImage: "./logo.png",
    brandUrl: "./",
    colorPrimary: "#b7460c",
    colorSecondary: "#923506",
    appBg: "#faf9f6",
    textColor: "#24231f",
  }),
  layoutCustomisations: {
    showPanel: ({ storyId }, visible) => storyId?.startsWith("components--") && visible,
  },
});
