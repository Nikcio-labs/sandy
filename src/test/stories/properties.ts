import { setup } from "../../features/setup/components/SetupWindow.rules.ts";
import { search } from "../../features/dashboard/components/SandboxList.rules.ts";
import { errors, lifecycle } from "../../features/dashboard/components/SandboxInspector.rules.ts";
import { names } from "../../features/create/components/ReviewStep.rules.ts";
import { tools } from "../../features/create/components/MixinStep.rules.ts";
import { connection } from "../../features/connect/components/ConnectDialog.rules.ts";
import { deletion } from "../../features/templates/components/TemplatesPage.rules.ts";
import { servers } from "../../features/mcp/components/McpServersPage.rules.ts";
import {
  disabled,
  focus,
  secrets,
  suggestions,
} from "../../features/settings/components/Secrets.rules.ts";
import { updates } from "../../features/updates/components/Updates.rules.ts";

// The manager and Docs need the rule descriptions without importing Playwright or fast-check.
const journeys = {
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
};

function explore(entry: keyof typeof journeys) {
  return {
    story: journeys[entry].story,
    components: [] as string[],
    rule: "After each generated click, edit, hover, keypress, scroll or resize, Sandy must remain visible and every UI invariant must still hold.",
  };
}
const exploration = {
  fuzzSetup: explore("setup"),
  fuzzDashboard: explore("lifecycle"),
  fuzzCreate: explore("names"),
  fuzzConnect: explore("connection"),
  fuzzTemplates: explore("deletion"),
  fuzzServers: explore("servers"),
  fuzzSettings: explore("secrets"),
  fuzzUpdates: explore("updates"),
};
export const properties = { ...journeys, ...exploration };

export type Property = keyof typeof properties;

export const propertyKeys = Object.keys(properties) as Property[];
export const providerId = "sandy/properties";
export const statusId = (key: Property) => `${providerId}/${key}`;

// A feature's Docs page and its nested flows share the same checks, including cases starting inside a flow.
export function windowProperties(id: string) {
  const section = id.split("--")[0];
  const feature = Object.values(exploration)
    .map(({ story }) => story.split("--")[0])
    .find((root) => section === root || section.startsWith(`${root}-`));
  return propertyKeys.filter((key) => {
    const group = properties[key].story.split("--")[0];
    return feature && (group === feature || group.startsWith(`${feature}-`));
  });
}

export function relatedProperties(id: string) {
  if (id.startsWith("windows-")) return windowProperties(id);
  return propertyKeys.filter((key) => {
    const { story, components } = properties[key];
    return story === id || components.some((slug) => id === `components-${slug}`);
  });
}
