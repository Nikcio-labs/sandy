import type { Property } from "../stories/properties.ts";
import { setup, pendingSignIn } from "../../features/setup/components/SetupWindow.properties.ts";
import { search } from "../../features/dashboard/components/SandboxList.properties.ts";
import {
  errors,
  inspectorScroll,
  lifecycle,
} from "../../features/dashboard/components/SandboxInspector.properties.ts";
import { names } from "../../features/create/components/ReviewStep.properties.ts";
import { tools } from "../../features/create/components/MixinStep.properties.ts";
import { connection } from "../../features/connect/components/ConnectDialog.properties.ts";
import {
  deletion,
  templateNavigation,
} from "../../features/templates/components/TemplatesPage.properties.ts";
import { yamlAutocomplete } from "../../features/templates/components/YamlEditor.properties.ts";
import { servers } from "../../features/mcp/components/McpServersPage.properties.ts";
import {
  disabled,
  focus,
  secrets,
  suggestions,
} from "../../features/settings/components/Secrets.properties.ts";
import { providersLayout } from "../../features/settings/components/Providers.properties.ts";
import { updates } from "../../features/updates/components/Updates.properties.ts";

import { fuzz } from "./fuzz.ts";

export const checks = {
  setup,
  pendingSignIn,
  search,
  lifecycle,
  inspectorScroll,
  names,
  connection,
  deletion,
  templateNavigation,
  yamlAutocomplete,
  servers,
  secrets,
  suggestions,
  providersLayout,
  tools,
  updates,
  disabled,
  errors,
  focus,
  fuzzSetup: fuzz,
  fuzzDashboard: fuzz,
  fuzzCreate: fuzz,
  fuzzConnect: fuzz,
  fuzzTemplates: fuzz,
  fuzzServers: fuzz,
  fuzzSettings: fuzz,
  fuzzUpdates: fuzz,
} satisfies Record<Property, typeof fuzz>;
