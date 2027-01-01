import type { Property } from "../stories/properties.ts";
import { setup } from "../stories/windows/setup.properties.ts";
import { search, lifecycle, errors } from "../stories/windows/dashboard.properties.ts";
import { names, tools } from "../stories/windows/create.properties.ts";
import { connection } from "../stories/windows/connect.properties.ts";
import { deletion } from "../stories/windows/templates.properties.ts";
import { servers } from "../stories/windows/mcp.properties.ts";
import { secrets, suggestions, disabled, focus } from "../stories/windows/settings.properties.ts";
import { updates } from "../stories/windows/updates.properties.ts";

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
