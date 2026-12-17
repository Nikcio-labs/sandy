import { create } from "storybook/theming";

// Values mirror src/styles/theme.css so the Storybook shell and docs pages
// share the app's warm paper, ink, and clay palette.
export const sandyPalette = {
  paper: "#faf9f6",
  surface: "#ffffff",
  surfaceSoft: "#f8f7f4",
  surfaceSunken: "#efeee9",
  rail: "#f3f1eb",
  line: "#e6e3dc",
  lineStrong: "#d4d0c6",
  ink: "#24231f",
  muted: "#5e5c55",
  brand: "#b7460c",
  brandDark: "#923506",
  brandSoft: "#ffe8d2",
  brandFaint: "#fff6ec",
  sun: "#f69035",
  fieldBorder: "#908d83",
} as const;

export const sandyTheme = create({
  base: "light",
  brandTitle: "Sandy",
  brandImage: "./logo.png",
  brandUrl: "./",
  brandTarget: "_self",
  colorPrimary: sandyPalette.brand,
  colorSecondary: sandyPalette.brandDark,
  appBg: sandyPalette.rail,
  appContentBg: sandyPalette.paper,
  appPreviewBg: sandyPalette.paper,
  appHoverBg: sandyPalette.surfaceSunken,
  appBorderColor: sandyPalette.line,
  appBorderRadius: 6,
  // Gabarito is loaded by the preview stylesheet; the manager falls back to
  // the system stack because it does not import the app styles.
  fontBase: '"Gabarito", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
  fontCode: 'ui-monospace, "SFMono-Regular", Consolas, monospace',
  textColor: sandyPalette.ink,
  textInverseColor: sandyPalette.surface,
  textMutedColor: sandyPalette.muted,
  barTextColor: sandyPalette.muted,
  barHoverColor: sandyPalette.ink,
  barSelectedColor: sandyPalette.brand,
  barBg: sandyPalette.surface,
  buttonBg: sandyPalette.surface,
  buttonBorder: sandyPalette.lineStrong,
  booleanBg: sandyPalette.surfaceSunken,
  booleanSelectedBg: sandyPalette.surface,
  inputBg: sandyPalette.surface,
  inputBorder: sandyPalette.fieldBorder,
  inputTextColor: sandyPalette.ink,
  inputBorderRadius: 4,
});
