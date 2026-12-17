import { useState } from "react";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, within } from "storybook/test";
import { Avatar } from "../../common/components/Avatar";
import BootSplash from "../../common/components/BootSplash";
import { CheckboxField, RadioField } from "../../common/components/CheckboxField";
import { Combobox } from "../../common/components/Combobox";
import { Dunes } from "../../common/components/Dunes";
import { ErrorBanner } from "../../common/components/ErrorBanner";
import Icon from "../../common/components/Icon";
import InfoTip from "../../common/components/InfoTip";
import { LaunchConsole } from "../../common/components/LaunchConsole";
import { OptionCard } from "../../common/components/OptionCard";
import { PageHead } from "../../common/components/PageHead";
import { Pane } from "../../common/components/Pane";
import { PathField } from "../../common/components/PathField";
import { SearchField } from "../../common/components/SearchField";
import { SecretField } from "../../common/components/SecretInput";
import { SelectField } from "../../common/components/SelectField";
import { StatePill } from "../../common/components/StatePill";
import { StatusStrip as StatusStripComponent } from "../../common/components/StatusStrip";
import { SwitchField } from "../../common/components/SwitchField";
import { TextAreaField } from "../../common/components/TextAreaField";
import { TextField } from "../../common/components/TextField";
import { Toast, ToastHost } from "../../common/components/Toast";
import {
  cliNameCheck,
  portCheck,
  requiredValue,
  urlCheck,
  validateWith,
} from "../../common/lib/validation";
import "./gallery.css";

export default {
  title: "Components",
  tags: ["autodocs"],
  parameters: {
    docs: {
      description: {
        component:
          "Shared controls from `src/common/components`: buttons, fields and validation states, menus, choice cards, banners, status strips, notifications, progress, and layout primitives. Stories that define args expose them in the Controls panel.",
      },
    },
  },
  decorators: [
    (Story, { tags }) =>
      tags.includes("splash") ? (
        <Story />
      ) : (
        <div className="sample">
          <Story />
        </div>
      ),
  ],
} satisfies Meta;

export const Buttons = () => (
  <div className="actions">
    <button className="btn primary">
      <Icon name="create" /> Create sandbox
    </button>
    <button className="btn ink">
      <Icon name="terminal" size={16} /> Open sandbox
    </button>
    <button className="btn">Cancel</button>
    <button className="btn danger">
      <Icon name="trash" /> Remove
    </button>
    <button className="btn small">Start</button>
    <button className="btn" disabled>
      Stop
    </button>
    <button className="iconbtn" aria-label="Refresh">
      <Icon name="refresh" />
    </button>
    <button className="textbtn">Try again</button>
  </div>
);

export const Avatars: StoryObj<typeof Avatar> = {
  args: { name: "web" },
  render: ({ name }) => {
    const samples = [
      "web",
      "api",
      "docs",
      "build",
      "data",
      "dev",
      "staging",
      "scratch",
      "playground",
      "worker",
      "queue",
      "search",
      "auth",
      "support",
      "train",
      "report",
      "preview",
      "nightly",
      "design",
      "frontend",
      "ops",
      "media",
      "blog",
      "box",
      "bucket",
    ].filter((sample) => sample !== name);
    return (
      <div className="avatar-grid">
        <Avatar name={name} />
        {samples.map((sample) => (
          <Avatar key={sample} name={sample} />
        ))}
      </div>
    );
  },
};
export const StatePills: StoryObj<typeof StatePill> = {
  args: { state: "running" },
  render: ({ state }) => (
    <div className="actions">
      <StatePill state={state} />
      {["stopped", "starting", ""].map((sample) => (
        <StatePill key={sample} state={sample} />
      ))}
    </div>
  ),
};
export const StatusStrip: StoryObj<typeof StatusStripComponent> = {
  args: {
    children: "Couldn’t refresh your sandboxes.",
    detail: "Could not reach the sandbox daemon. Check that Docker is running and try again.",
    actionLabel: "Try again",
    disabled: false,
    onAction: fn(),
  },
  parameters: {
    test: { clearMocks: true },
    docs: {
      description: {
        story:
          "Error strip with detail and a mocked retry action, a strip without an action, and the empty reserved slot that keeps layout stable. Clicking the retry button records one call in Actions.",
      },
    },
  },
  render: (args) => (
    <div className="input-samples">
      <StatusStripComponent {...args} />
      <StatusStripComponent detail="Timed out while stopping web.">
        Couldn’t stop web.
      </StatusStripComponent>
      <StatusStripComponent />
    </div>
  ),
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole("button", { name: "Try again" }));
    await expect(args.onAction).toHaveBeenCalledTimes(1);
  },
};
export function SandboxSunrise() {
  const [awake, setAwake] = useState(true);
  return (
    <div className="sunrise-sample">
      <Dunes awake={awake} />
      <div className="actions">
        <StatePill state={awake ? "running" : "stopped"} />
        <button className="btn small" onClick={() => setAwake(!awake)}>
          {awake ? "Stop" : "Start"}
        </button>
      </div>
    </div>
  );
}
export const Badges = () => (
  <div className="actions">
    <span className="badge">12</span>
    <span className="badge accent">Agent</span>
    <span className="badge green">Recommended</span>
    <span className="badge pill">v4.0.0</span>
  </div>
);
export function Fields() {
  const [name, setName] = useState("web-app");
  const [agent, setAgent] = useState("shell");
  const [note, setNote] = useState("");
  const [sources, setSources] = useState(
    '[\n  "docker.io/",\n  "dhi.io/",\n  "github.com/nikcio/docker-sandboxing",\n  "github.com/nikcio/docker-sandboxing.git"\n]',
  );
  const [workspace, setWorkspace] = useState("/home/user/projects/web");
  const [checked, setChecked] = useState(true);
  const [readOnly, setReadOnly] = useState(false);
  const [enabled, setEnabled] = useState(true);
  const [secret, setSecret] = useState("ghp_example");
  const [scope, setScope] = useState("global");

  return (
    <div className="input-samples">
      <TextField
        label="Sandbox name"
        value={name}
        placeholder="Sandbox name"
        validate={validateWith(cliNameCheck)}
        onChange={(event) => setName(event.target.value)}
        help="Start with a letter or number. Dots, underscores, and hyphens are allowed."
      />
      <SelectField
        label="Agent"
        value={agent}
        onChange={(event) => setAgent(event.target.value)}
      >
        <option value="shell">Shell</option>
        <option value="claude-code">Claude Code</option>
        <option value="codex">Codex</option>
      </SelectField>
      <TextAreaField
        label="Notes"
        rows={3}
        value={note}
        placeholder="Optional launch notes"
        onChange={(event) => setNote(event.target.value)}
      />
      <TextAreaField
        label="Kit sources (JSON)"
        rows={3}
        maxRows={10}
        autoGrow
        mono
        value={sources}
        validate={validateWith((value) => {
          try {
            JSON.parse(value);
            return null;
          } catch {
            return "Enter valid JSON.";
          }
        })}
        help="Grows with the value and scrolls after ten rows."
        onChange={(event) => setSources(event.target.value)}
      />
      <PathField
        label="Workspace folder"
        value={workspace}
        onChange={(event) => setWorkspace(event.target.value)}
        onBrowse={() => {}}
      />
      <CheckboxField
        label="Clone mode"
        checked={checked}
        onChange={(event) => setChecked(event.target.checked)}
      />
      <RadioField
        name="fields-example"
        label="Read-only"
        checked={readOnly}
        onChange={(event) => setReadOnly(event.target.checked)}
      />
      <SwitchField
        label="Enabled"
        checked={enabled}
        onChange={setEnabled}
        className="provider-toggle"
      />
      <SecretField
        label="API key"
        value={secret}
        onChange={(event) => setSecret(event.target.value)}
        help="Stored in your operating system’s credential manager."
      />
      <div className="field">
        <label htmlFor="fields-scope">Scope</label>
        <Combobox
          id="fields-scope"
          value={scope}
          onChange={setScope}
          options={["global", "web", "experiments"]}
          placeholder="global or a sandbox name"
          label="Scope"
        />
      </div>
      <SearchField
        value=""
        onChange={() => {}}
        placeholder="Search sandboxes…"
        label="Search sandboxes"
        wide
      />
    </div>
  );
}

export function ValidationStates() {
  return (
    <div className="input-samples">
      <TextField
        label="Valid name"
        value="web-app"
        validate={validateWith(cliNameCheck)}
        showValidation
        onChange={() => {}}
      />
      <TextField
        label="Invalid port"
        value="70000"
        validate={validateWith(portCheck)}
        showValidation
        onChange={() => {}}
      />
      <TextField
        label="Required value"
        value=""
        validate={requiredValue}
        showValidation
        onChange={() => {}}
      />
      <TextField
        label="Invalid URL"
        value="mcp.example.com"
        validate={validateWith((value) => urlCheck(value, "server URL"))}
        showValidation
        onChange={() => {}}
      />
      <TextAreaField
        label="Invalid JSON"
        rows={2}
        value='{"sandboxes": }'
        validate={validateWith((value) => {
          try {
            JSON.parse(value);
            return null;
          } catch {
            return "Enter valid JSON.";
          }
        })}
        showValidation
        onChange={() => {}}
      />
      <TextField
        label="Kit pattern (invalid)"
        value="1.2.3"
        validation={{ state: "invalid", message: "Use a value that matches this setting’s pattern." }}
        help="Enter a version starting with v, such as v1.2.3."
        onChange={() => {}}
      />
      <SelectField
        label="Required choice"
        value=""
        validate={() => ({
          state: "invalid",
          message: "Choose an agent.",
        })}
        showValidation
        onChange={() => {}}
      >
        <option value="">Choose a value</option>
        <option value="shell">Shell</option>
      </SelectField>
    </div>
  );
}

function OpenSelectSample() {
  const [agent, setAgent] = useState("shell");
  return (
    <SelectField
      label="Agent"
      value={agent}
      onChange={(event) => setAgent(event.target.value)}
      help="The open dropdown uses the app surface, radius, and accent instead of native browser chrome."
    >
      <option value="shell">Shell</option>
      <option value="claude-code">Claude Code</option>
      <option value="codex">Codex</option>
    </SelectField>
  );
}

export const OpenSelect: StoryObj = {
  render: OpenSelectSample,
  play: async ({ canvas, canvasElement, userEvent }) => {
    const trigger = canvas.getByRole("combobox", { name: /^Agent\b/ });
    await expect(trigger).toHaveAttribute("aria-expanded", "false");
    await userEvent.click(trigger);
    const listbox = await within(canvasElement.ownerDocument.body).findByRole("listbox", {
      name: "Agent",
    });
    await expect(trigger).toHaveAttribute("aria-expanded", "true");
    await expect(within(listbox).getAllByRole("option")).toHaveLength(3);
    await expect(within(listbox).getByRole("option", { name: "Shell" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
  },
};

export function ChoiceCards() {
  const [choice, setChoice] = useState("mixin");
  const [tools, setTools] = useState<string[]>(["playwright"]);
  const toggle = (name: string) =>
    setTools((current) =>
      current.includes(name) ? current.filter((item) => item !== name) : [...current, name],
    );
  return (
    <div className="input-samples">
      <div className="options" role="radiogroup" aria-label="Kit kind">
        <OptionCard
          type="radio"
          name="choice-card-kind"
          value="agent"
          checked={choice === "agent"}
          onChange={() => setChoice("agent")}
          title={<strong>Agent</strong>}
          description="The tools a sandbox starts with."
        />
        <OptionCard
          type="radio"
          name="choice-card-kind"
          value="mixin"
          checked={choice === "mixin"}
          onChange={() => setChoice("mixin")}
          title={<strong>Mixin</strong>}
          description="Extra runtimes, CLIs, or network rules."
        />
      </div>
      <div className="options">
        <OptionCard
          type="checkbox"
          checked={tools.includes("playwright")}
          onChange={() => toggle("playwright")}
          title={<strong>Playwright</strong>}
          description="Browser automation for UI checks."
        />
      </div>
    </div>
  );
}
export function Search() {
  const [value, setValue] = useState("");
  return (
    <SearchField
      value={value}
      onChange={setValue}
      placeholder="Search sandboxes…"
      label="Search sandboxes"
      wide
    />
  );
}
export function ScopeCombobox() {
  const [value, setValue] = useState("");
  return (
    <Combobox
      value={value}
      onChange={setValue}
      label="Scope"
      placeholder="Choose scope"
      options={["global", "web", "experiments"]}
    />
  );
}
export const OpenCombobox: StoryObj = {
  // Render through an inline arrow so Storybook does not treat this story as an alias of the exported ScopeCombobox story.
  render: () => <ScopeCombobox />,
  play: async ({ canvas, canvasElement, userEvent }) => {
    const input = canvas.getByRole("combobox", { name: "Scope" });
    await expect(input).toHaveAttribute("aria-expanded", "false");
    await userEvent.click(input);
    const listbox = await within(canvasElement.ownerDocument.body).findByRole("listbox", {
      name: "Scope",
    });
    await expect(input).toHaveAttribute("aria-expanded", "true");
    await expect(
      within(listbox)
        .getAllByRole("option")
        .map((option) => option.textContent),
    ).toEqual(["global", "web", "experiments"]);
  },
};
export const InformationTip: StoryObj = {
  render: () => (
    <div className="actions">
      Recommended <InfoTip label="Shell lets you choose the tools for your environment." />
    </div>
  ),
  play: async ({ canvas, canvasElement }) => {
    const trigger = canvas.getByRole("img", {
      name: "Shell lets you choose the tools for your environment.",
    });
    trigger.focus();
    const bubble = await within(canvasElement.ownerDocument.body).findByText(
      "Shell lets you choose the tools for your environment.",
    );
    await expect(trigger).toHaveFocus();
    await expect(bubble).toBeVisible();
  },
};
export const Banners = () => (
  <>
    <div className="banner">Finish setting up Sandy to create sandboxes.</div>
    <ErrorBanner
      title="Couldn’t refresh your sandboxes."
      actionLabel="Try again"
      onAction={() => {}}
    >
      <p>Could not reach the sandbox daemon.</p>
    </ErrorBanner>
  </>
);
export const Console: StoryObj<typeof LaunchConsole> = {
  name: "Launch console",
  args: { phase: { kind: "starting" }, lines: ["Preparing web", "Starting sandbox…"] },
  render: (args) => <LaunchConsole {...args} />,
};
export const Progress = () => (
  <>
    <div className="statusline">
      <span className="spinner" />
      Downloading…
    </div>
    <progress className="progress-track" value={65} max={100} aria-label="Download" />
    <div className="skeleton">
      <div className="bone face" />
      <div>
        <div className="bone line" />
        <div className="bone line short" />
      </div>
    </div>
  </>
);
export function Notifications() {
  const [success, setSuccess] = useState(true);
  const [error, setError] = useState(true);
  return (
    <>
      {success && (
        <Toast
          notice={{ kind: "success", text: "Stopped web." }}
          onDismiss={() => setSuccess(false)}
        />
      )}
      {error && (
        <ToastHost
          notice={{ kind: "error", text: "Couldn’t restart experiments." }}
          onDismiss={() => setError(false)}
        />
      )}
    </>
  );
}
export const PageHeading: StoryObj<typeof PageHead> = {
  args: { title: "Templates", subtitle: "Saved environments" },
  render: (args) => (
    <PageHead {...args} action={<button className="btn primary">Create template</button>} />
  ),
};
export const DetailPane = () => (
  <Pane
    label="Web app"
    backLabel="Templates"
    onBack={() => {}}
    actions={<button className="btn">Edit</button>}
  >
    <dl className="details">
      <dt>Agent</dt>
      <dd>claude</dd>
    </dl>
  </Pane>
);
export const Splash: StoryObj = {
  tags: ["splash"],
  globals: { viewport: { value: "splash" } },
  render: () => <BootSplash />,
};
