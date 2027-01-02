import { setup, pendingSignIn } from "../../features/setup/components/SetupWindow.rules.ts";
import { search } from "../../features/dashboard/components/SandboxList.rules.ts";
import {
  errors,
  inspectorScroll,
  lifecycle,
} from "../../features/dashboard/components/SandboxInspector.rules.ts";
import { names } from "../../features/create/components/ReviewStep.rules.ts";
import { tools } from "../../features/create/components/MixinStep.rules.ts";
import { connection } from "../../features/connect/components/ConnectDialog.rules.ts";
import {
  deletion,
  templateNavigation,
} from "../../features/templates/components/TemplatesPage.rules.ts";
import { yamlAutocomplete } from "../../features/templates/components/YamlEditor.rules.ts";
import { servers } from "../../features/mcp/components/McpServersPage.rules.ts";
import {
  disabled,
  focus,
  secrets,
  suggestions,
} from "../../features/settings/components/Secrets.rules.ts";
import { providersLayout } from "../../features/settings/components/Providers.rules.ts";
import { updates } from "../../features/updates/components/Updates.rules.ts";

// The manager and Docs need the rule descriptions without importing Playwright or fast-check.
const journeys = {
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
};

function explore(entry: keyof typeof journeys, label: string) {
  return {
    title: `UI fuzzing (${label})`,
    story: journeys[entry].story,
    rule: "After each generated click, edit, hover, keypress, scroll or resize, Sandy must remain visible and every UI invariant must still hold.",
  };
}
const exploration = {
  fuzzSetup: explore("setup", "Setup"),
  fuzzDashboard: explore("lifecycle", "Dashboard"),
  fuzzCreate: explore("names", "Create"),
  fuzzConnect: explore("connection", "Connect"),
  fuzzTemplates: explore("deletion", "Templates"),
  fuzzServers: explore("servers", "MCP servers"),
  fuzzSettings: explore("secrets", "Settings"),
  fuzzUpdates: explore("updates", "Updates"),
};
export const properties = { ...journeys, ...exploration };

export type Property = keyof typeof properties;

export const propertyKeys = Object.keys(properties) as Property[];
export const providerId = "sandy/properties";
export const statusId = (key: Property) => `${providerId}/${key}`;

// A feature's Docs page lists all interactive checks for that feature.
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

// Each story's Properties panel only shows interactive checks whose entry story is that exact story.
export function storyProperties(id: string) {
  return propertyKeys.filter((key) => properties[key].story === id);
}
