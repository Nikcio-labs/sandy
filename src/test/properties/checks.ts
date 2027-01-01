import type { Property } from "../stories/properties.ts";
import { setup } from "../../features/setup/components/SetupWindow.properties.ts";
import { search } from "../../features/dashboard/components/SandboxList.properties.ts";
import {
  errors,
  lifecycle,
} from "../../features/dashboard/components/SandboxInspector.properties.ts";
import { names } from "../../features/create/components/ReviewStep.properties.ts";
import { tools } from "../../features/create/components/MixinStep.properties.ts";
import { connection } from "../../features/connect/components/ConnectDialog.properties.ts";
import { deletion } from "../../features/templates/components/TemplatesPage.properties.ts";
import { servers } from "../../features/mcp/components/McpServersPage.properties.ts";
import {
  disabled,
  focus,
  secrets,
  suggestions,
} from "../../features/settings/components/Secrets.properties.ts";
import { updates } from "../../features/updates/components/Updates.properties.ts";

import { fuzz } from "./fuzz.ts";

export const checks = {
  setup,
  search,
  lifecycle,
  names,
  connection,
  deletion,
  servers,
  secrets,
  suggestions,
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
