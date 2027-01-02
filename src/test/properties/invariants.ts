import {
  namedIcons,
  buttonPadding,
  buttonSpacing,
  singleActionSpinner,
} from "../../common/components/Button.properties.ts";
import {
  maxNotifications,
  announcedNotifications,
} from "../../common/components/Toast.properties.ts";
import { accessibleTips } from "../../common/components/InfoTip.properties.ts";
import { statusSlot } from "../../common/components/StatusStrip.properties.ts";
import { launchLog } from "../../common/components/LaunchConsole.properties.ts";
import { progressRange } from "../../common/components/Progress.properties.ts";
import { visibleErrors } from "../../common/components/ErrorBanner.properties.ts";
import { matchingAvatars } from "../../common/components/Avatar.properties.ts";
import { stateLabels } from "../../common/components/StatePill.properties.ts";
import { namedSearch } from "../../common/components/SearchField.properties.ts";
import { secretVisibility } from "../../common/components/SecretInput.properties.ts";
import {
  dialogFocus,
  dialogCloseVisible,
  dialogContract,
} from "../../common/components/Dialog.properties.ts";
import { evenSpacing, noHorizontalOverflow } from "../../styles/layout.properties.ts";
import { headings } from "../../common/components/PageHead.properties.ts";
import { splashStatus } from "../../common/components/BootSplash.properties.ts";
import { disabledDropdown } from "../../common/components/SelectField.properties.ts";
import { activeOption, anchoredMenuBounds } from "../../common/components/Combobox.properties.ts";
import { switchState } from "../../common/components/SwitchField.properties.ts";
import { paneNavigation, paneMotion } from "../../common/components/Pane.properties.ts";
import { selectionState } from "../../common/components/OptionCard.properties.ts";

export const invariants = [
  maxNotifications,
  announcedNotifications,
  visibleErrors,
  dialogFocus,
  dialogCloseVisible,
  dialogContract,
  activeOption,
  anchoredMenuBounds,
  disabledDropdown,
  selectionState,
  switchState,
  buttonPadding,
  buttonSpacing,
  singleActionSpinner,
  evenSpacing,
  noHorizontalOverflow,
  stateLabels,
  matchingAvatars,
  namedSearch,
  secretVisibility,
  progressRange,
  launchLog,
  namedIcons,
  statusSlot,
  accessibleTips,
  headings,
  paneNavigation,
  paneMotion,
  splashStatus,
];
