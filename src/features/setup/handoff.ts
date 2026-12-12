import { Window, emit, getCurrentWindow } from "../../common/platform";

/** Emitted by the setup window whenever it finishes a wizard pass. */
export const SETUP_DONE_EVENT = "sandy://setup-done";

/**
 * Reveal the main window once setup no longer blocks it, and drop the splash
 * if it is still up. The splash may already be gone (closed by the setup
 * window's handoff after first-run setup, or by the user); failures are
 * ignored because nothing remains to retry.
 */
export async function revealMainWindow() {
  await getCurrentWindow().show();
  await (await Window.getByLabel("splash"))?.close().catch(() => {});
}

/** Tell the main window its setup status is stale after a wizard pass. */
export function announceSetupDone() {
  return emit(SETUP_DONE_EVENT);
}
