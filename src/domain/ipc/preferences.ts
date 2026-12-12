import { invoke } from "./transport";

export interface PreferencesDto {
  clipboard_tip_dismissed: boolean;
}

export const getPreferences = () => invoke<PreferencesDto>("get_preferences");
export const dismissClipboardTip = () => invoke<PreferencesDto>("dismiss_clipboard_tip");
