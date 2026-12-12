import * as preferencesIpc from "./ipc/preferences";
import type { PreferencesDto } from "./ipc/preferences";

/** Sandy-owned state that is not a sandbox setting owned by the `sbx` CLI. */
export interface Preferences {
  clipboardTipDismissed: boolean;
}

export const toPreferences = (dto: PreferencesDto): Preferences => ({
  clipboardTipDismissed: dto.clipboard_tip_dismissed,
});

export const getPreferences = async () => toPreferences(await preferencesIpc.getPreferences());

export const dismissClipboardTip = async () =>
  toPreferences(await preferencesIpc.dismissClipboardTip());
