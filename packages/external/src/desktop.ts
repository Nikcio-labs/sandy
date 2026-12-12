export { getVersion } from "@tauri-apps/api/app";
export { emit, listen } from "@tauri-apps/api/event";
export { getCurrentWindow, Window } from "@tauri-apps/api/window";
export { openPath, openUrl } from "@tauri-apps/plugin-opener";
export { check } from "@tauri-apps/plugin-updater";

export async function relaunch() {
  const process = await import("@tauri-apps/plugin-process");
  await process.relaunch();
}
