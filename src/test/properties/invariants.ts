import {
  buttonPadding,
  buttonSpacing,
  namedIcons,
} from "../stories/components/actions.properties.ts";
import {
  maxNotifications,
  announcedNotifications,
  visibleErrors,
  progressRange,
  launchLog,
  statusSlot,
  accessibleTips,
} from "../stories/components/feedback.properties.ts";
import { matchingAvatars, stateLabels } from "../stories/components/identity.properties.ts";
import { namedSearch, secretVisibility } from "../stories/components/inputs.properties.ts";
import {
  dialogFocus,
  evenSpacing,
  headings,
  splashStatus,
} from "../stories/components/layout.properties.ts";
import {
  activeOption,
  disabledDropdown,
  selectionState,
} from "../stories/components/selection.properties.ts";

export const invariants = [
  maxNotifications,
  announcedNotifications,
  visibleErrors,
  dialogFocus,
  activeOption,
  disabledDropdown,
  selectionState,
  buttonPadding,
  buttonSpacing,
  evenSpacing,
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
  splashStatus,
];
