import config from "../src-tauri/tauri.conf.json" with { type: "json" };

function windowSize(label: string, compact = false) {
  const window = config.app.windows.find((entry) => entry.label === label);
  if (!window) throw new Error(`Unknown Sandy window: ${label}`);
  return {
    width: (compact && window.minWidth) || window.width,
    height: (compact && window.minHeight) || window.height,
  };
}

export const windows = {
  desktop: windowSize("main"),
  compact: windowSize("main", true),
  setup: windowSize("setup"),
  splash: windowSize("splash"),
};
