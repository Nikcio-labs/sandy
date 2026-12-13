import type { Meta, StoryObj } from "@storybook/react-vite";
import { userEvent, within } from "storybook/test";
import App from "../../App";
import { SetupWindow } from "../../features/setup";
import { defaultHandlers } from "../fixtures";
import { installTauriMock } from "../tauri-mock";
import { defaultWindow, type scenarios } from "../mode/overrides";
import { sandboxHandlers } from "../mode/sandboxes";
import { workflowHandlers } from "../mode/workflows";

export default {
  title: "Windows",
  component: App,
} satisfies Meta<typeof App>;

type Preset = (typeof scenarios)[number];
type Action =
  | string
  | RegExp
  | { role: "radio" | "checkbox"; name: RegExp }
  | { select: { name: RegExp; value: string } }
  | { project: string }
  | { reveal: string }
  | { scrollTo: string };

// Use the same stateful desktop bridge as testing mode. Each story starts
// fresh, even when switching between two stories on the same canvas.
function screen(preset: Preset, actions: Action[], ready: RegExp): StoryObj<typeof App> {
  const label = defaultWindow(preset);
  return {
    globals: label === "setup" ? { viewport: { value: "setup" } } : {},
    beforeEach() {
      const mock = installTauriMock(label);
      for (const [command, handler] of Object.entries(defaultHandlers))
        mock.handle(command, handler);
      workflowHandlers(mock, sandboxHandlers(mock, preset));
      if (preset === "error") {
        mock.handle("sandboxes", () => {
          throw new Error("Could not reach the sandbox daemon.");
        });
      }
    },
    render: () => (label === "setup" ? <SetupWindow /> : <App />),
    async play({ canvasElement }) {
      const canvas = within(canvasElement);
      for (const action of actions) {
        if (typeof action === "object" && "project" in action) {
          await userEvent.type(await canvas.findByPlaceholderText("Template name"), action.project);
        } else if (typeof action === "object" && "select" in action) {
          const combobox = await canvas.findByRole("combobox", { name: action.select.name });
          await within(combobox).findByRole("option", { name: action.select.value });
          await userEvent.selectOptions(combobox, action.select.value);
        } else if (typeof action === "object" && "reveal" in action) {
          await userEvent.click(await canvas.findByText(action.reveal));
        } else if (typeof action === "object" && "scrollTo" in action) {
          (await canvas.findByText(action.scrollTo)).scrollIntoView({ block: "center" });
        } else {
          const { role, name } =
            typeof action === "object" && "role" in action
              ? action
              : { role: "button", name: action };
          const target = await canvas.findByRole(role, { name });
          await userEvent.click(target.closest("label") ?? target);
        }
      }
      await canvas.findAllByText(ready);
    },
  };
}

// Storybook extracts tags statically, so keep them literal on each export.
const compact = { viewport: { value: "compact" } };
export const Dashboard = screen("ready", [], /^experiments$/);
export const CompactDashboard = { ...Dashboard, globals: compact, tags: ["compact"] };
export const CompactInspector = {
  ...screen("ready", [/^web\b/], /Open sandbox/),
  globals: compact,
  tags: ["compact"],
};
export const Filtered = screen("ready", [/^Stopped 1/], /Showing 1 of 2 sandboxes/);
export const Stopped = screen("ready", [/^experiments\b/], /Start sandbox/);
export const RemoveSandbox = screen("ready", [/^experiments\b/, "Remove"], /Remove experiments\?/);
export const Empty = screen("empty", [], /Room for your next project/);
export const Unavailable = screen("error", [], /Could not reach the sandbox daemon/);
export const RestartService = screen("restart", [], /Restart service/);
export const ClipboardTip = screen("clipboard", [], /Paste screenshots into agent chats/);
export const Install = { ...screen("setup", [], /Install the sbx CLI/), tags: ["setup"] };
export const Login = { ...screen("login", [], /Sign in to Docker/), tags: ["setup"] };
export const SetupComplete = {
  ...screen("login", ["Sign in", "Finish setup"], /Start using Sandy/),
  tags: ["setup"],
};

export const Terminal = screen("ready", ["Open web"], /Open Terminal/);
export const Editor = screen("ready", ["Open web", "VS Code"], /Connect with VS Code/);
export const CompactEditor = { ...Editor, globals: compact, tags: ["compact"] };
export const Server = screen("ready", ["Open web", "OpenCode Desktop"], /web\.sbx/);

const templates = ["Templates", /^Web app/];
export const Templates = screen("ready", ["Templates"], /Scratch/);
export const TemplateInspector = screen("ready", templates, /^Launch$/);
export const TemplateSource = screen(
  "ready",
  [...templates, { reveal: "Show saved YAML" }],
  /Copy YAML/,
);
export const Launch = screen("ready", [...templates, "Launch"], /Launch sandbox/);
export const CompactLaunch = {
  ...screen("ready", ["Templates", "Launch Web app"], /Launch sandbox/),
  globals: compact,
  tags: ["compact"],
};
export const CompactTemplate = { ...TemplateInspector, globals: compact, tags: ["compact"] };
export const DeleteTemplate = screen("ready", [...templates, "Delete"], /Delete template/);
export const EditTemplate = screen("ready", [...templates, "Edit"], /Update to v4\.0\.0/);

const create = ["Create sandbox"];
export const Discovery = screen("ready", create, /nikcio\/docker-sandboxing/);
export const Agents = screen("ready", [...create, "Next"], /Recommended/);
const mixins: Action[] = [
  ...create,
  "Next",
  { role: "radio", name: /^shell\b/ },
  "Choose tools",
  { role: "checkbox", name: /^node\b/ },
];
const review: Action[] = [...mixins, "Review template", { project: "web-tools" }];
export const Mixins = screen(
  "ready",
  [...mixins, { role: "checkbox", name: /^rust\b/ }, { role: "checkbox", name: /^github-cli\b/ }],
  /nodeVersion: lts/,
);
export const CompactMixins = { ...Mixins, globals: compact, tags: ["compact"] };
export const MixinVersion = screen(
  "ready",
  [...mixins, { select: { name: /node version/i, value: "v3.1.3" } }],
  /Update to v4\.0\.0/,
);
export const ToolSettings = screen(
  "ready",
  [...mixins, { role: "checkbox", name: /^rust\b/ }, /^rust$/],
  /rustVersion/,
);
export const ProjectDetails = screen("ready", review, /Save template/);
export const ProjectReview = screen(
  "ready",
  [...review, "Advanced"],
  /Advanced options/,
);
export const CompactAgents = { ...Agents, globals: compact, tags: ["compact"] };
export const CompactReview = { ...ProjectDetails, globals: compact, tags: ["compact"] };
export const Finished = screen("ready", [...review, "Save template"], /Template saved/);
export const Launched = screen("ready", [...review, "Save & launch"], /Sandbox launched/);
export const CompactLaunched = { ...Launched, globals: compact, tags: ["compact"] };

export const Settings = screen("ready", ["Settings"], /Check for updates/);
export const CompactSettings = { ...Settings, globals: compact, tags: ["compact"] };
export const Providers = screen("ready", ["Settings", /Kit providers/], /Save providers/);
export const Secrets = screen("ready", ["Settings", /^Secrets/], /no stored secrets/);
export const AddSecret = screen("ready", ["Settings", /^Secrets/, "Add secret"], /Scope/);
export const CompactSecret = { ...AddSecret, globals: compact, tags: ["compact"] };
export const SandboxSettings = screen(
  "ready",
  ["Settings", /Sandbox settings/],
  /clipboard\.imagePaste/,
);
export const CompactSandboxSettings = { ...SandboxSettings, globals: compact, tags: ["compact"] };
export const Diagnostics = screen("ready", ["Settings", /Advanced/], /start_sandbox/);
export const Update = screen("update", ["Settings"], /Download update/);
export const Changelog = screen("update", ["Settings", "See changes"], /Faster sandbox refreshes/);
