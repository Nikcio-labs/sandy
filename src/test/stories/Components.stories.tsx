import { useState } from "react";
import type { ReactNode } from "react";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, within } from "storybook/test";
import { Avatar, avatarStyle } from "../../common/components/Avatar";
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
import { Pane, PaneHeader } from "../../common/components/Pane";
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
import type { LaunchProgress } from "../../domain/templates";
import {
  cliNameCheck,
  portCheck,
  requiredValue,
  urlCheck,
  validateWith,
} from "../../common/lib/validation";
import { BehaviorRules, storyRules } from "./behavior";
import { properties } from "./properties";
import "./gallery.css";

function DemoCard({
  title,
  code,
  caption,
  wide,
  stack,
  children,
}: {
  title: string;
  code?: string;
  caption?: ReactNode;
  wide?: boolean;
  stack?: boolean;
  children: ReactNode;
}) {
  return (
    <div className={["demo-card", wide ? "demo-card--wide" : ""].filter(Boolean).join(" ")}>
      <div className="demo-card-head">
        <span className="demo-card-title">{title}</span>
        {code && <code className="demo-class">{code}</code>}
      </div>
      <div className={["demo-stage", stack ? "demo-stage--stack" : ""].filter(Boolean).join(" ")}>
        {children}
      </div>
      {caption && <p className="demo-caption">{caption}</p>}
    </div>
  );
}

export default {
  title: "Components",
  tags: ["autodocs"],
  parameters: {
    docs: {
      subtitle: "Shared controls, form fields, feedback, and layout primitives",
      description: {
        component:
          "Shared controls and styles from `src/common/components` and `src/styles`: buttons, badges, avatars and state pills, the Dunes SandboxSunrise animation, fields and validation states, selects, comboboxes, and search, choice cards, info tips, banners, status strips, notifications, progress, launch console, page headers, panes, and the boot splash. Each story labels its specimens with the component or CSS class and notes when to use it; stories with args expose them in the Controls panel.",
      },
    },
  },
  decorators: [
    (Story, { id }) => {
      if (id === "components--transparent-splash") return <Story />;
      const rules = Object.entries(properties).filter(([, { components }]) =>
        components.some((name) => id === `components--${name}`),
      );
      return (
        <div className="sample demo-stack">
          <Story />
          {rules.length > 0 && (
            <section className="behavior-rules">
              <h3 className="behavior-rules-title">Tested in the app and Storybook</h3>
              <ul className="behavior-rules-list">
                {rules.map(([key, { rule, story }]) => (
                  <li key={key}>
                    <a target="_top" href={`./?path=/story/${story}`}>
                      {key}
                    </a>{" "}
                    — {rule} <code>pnpm test:properties both {key}</code>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      );
    },
  ],
} satisfies Meta;

function ButtonsSample() {
  return (
    <div className="demo-grid">
      <DemoCard
        title="Primary"
        code=".btn.primary"
        caption="Main action on a page or dialog. Keep one primary action per surface."
      >
        <button type="button" className="btn primary">
          <Icon name="create" /> Create sandbox
        </button>
      </DemoCard>
      <DemoCard
        title="Ink"
        code=".btn.ink"
        caption="Dark secondary action for strong but non-primary choices."
      >
        <button type="button" className="btn ink">
          <Icon name="terminal" size={16} /> Open sandbox
        </button>
      </DemoCard>
      <DemoCard
        title="Standard"
        code=".btn"
        caption="Neutral bordered action for Cancel and other secondary choices."
      >
        <button type="button" className="btn">
          Cancel
        </button>
      </DemoCard>
      <DemoCard
        title="Danger"
        code=".btn.danger"
        caption="Soft destructive action with red text and border for removals."
      >
        <button type="button" className="btn danger">
          <Icon name="trash" /> Remove
        </button>
      </DemoCard>
      <DemoCard
        title="Small"
        code=".btn.small"
        caption="Compact 34px row action for dense lists and inline status strips."
      >
        <button type="button" className="btn small">
          Start
        </button>
      </DemoCard>
      <DemoCard
        title="Disabled"
        code=".btn[disabled]"
        caption="Unavailable action; muted opacity signals it cannot be pressed."
      >
        <button type="button" className="btn" disabled>
          Stop
        </button>
      </DemoCard>
      <DemoCard
        title="In progress"
        code='aria-disabled="true"'
        caption="A pending action keeps keyboard focus and announces its busy state."
      >
        <button type="button" className="btn" aria-disabled="true" aria-busy="true">
          <span className="spinner" aria-hidden="true" /> Starting…
        </button>
      </DemoCard>
      <DemoCard
        title="Icon-only"
        code=".iconbtn"
        caption="Square icon button for toolbars and fields. Always supply an aria-label."
      >
        <button type="button" className="iconbtn" aria-label="Refresh">
          <Icon name="refresh" />
        </button>
      </DemoCard>
      <DemoCard
        title="Text / borderless"
        code=".textbtn"
        caption="Borderless inline action for Try again, back links, and quiet links."
      >
        <button type="button" className="textbtn">
          Try again
        </button>
      </DemoCard>
    </div>
  );
}

export const Buttons: StoryObj = {
  render: ButtonsSample,
  parameters: {
    docs: {
      description: {
        story:
          "The button vocabulary from `src/styles/buttons.css`: primary, ink, standard, danger, small, disabled, icon-only, and borderless text actions, each labeled with its class and intended use.",
      },
    },
  },
};

const avatarSamples = [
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
  "web-25",
];

export const Avatars: StoryObj<typeof Avatar> = {
  args: { name: "web" },
  parameters: {
    docs: {
      description: {
        story:
          "Name-derived sandbox avatars: a controlled `args.name` specimen and a labeled grid of sample names. Edit `name` in Controls.",
      },
    },
  },
  render: ({ name }) => {
    const { glyph, palette } = avatarStyle(name);
    return (
      <div className="demo-stack">
        <BehaviorRules rules={storyRules.avatars} />
        <DemoCard
          title="Controlled sample"
          code="args.name"
          caption="Edit `name` in Controls to preview the tile and its metadata."
        >
          <div className="avatar-featured">
            <Avatar name={name} />
            <div className="avatar-meta">
              <strong>{name || "Empty name"}</strong>
              <code>
                glyph: {glyph} · tint: {palette || "default"}
              </code>
            </div>
          </div>
        </DemoCard>
        <DemoCard
          title="Deterministic name grid"
          code="25 sample names"
          stack
          caption="All 25 glyphs and eight tints. Each name produces the same tile in every view."
        >
          <div className="avatar-specimen-grid">
            {avatarSamples.map((sample) => (
              <div className="avatar-specimen" key={sample}>
                <Avatar name={sample} />
                <code>{sample}</code>
                <span className="help">
                  {avatarStyle(sample).glyph} · {avatarStyle(sample).palette || "brand"}
                </span>
              </div>
            ))}
          </div>
        </DemoCard>
      </div>
    );
  },
};

export const StatePills: StoryObj<typeof StatePill> = {
  args: { state: "running" },
  parameters: {
    docs: {
      description: {
        story:
          "Sandbox lifecycle pills: a controlled `state` specimen plus the canonical running, stopped, starting, and empty/Unknown states.",
      },
    },
  },
  render: ({ state }) => (
    <div className="demo-stack">
      <BehaviorRules rules={storyRules.statePills} />
      <DemoCard
        title="Controlled sample"
        code={`state=${JSON.stringify(state)}`}
        caption="Follows the `state` arg from Controls."
      >
        <StatePill state={state} />
      </DemoCard>
      <div className="demo-section">
        <h3 className="demo-section-title">All states</h3>
        <div className="demo-grid state-grid">
          <DemoCard title="Running" code={`state="running"`} caption="Running variant.">
            <StatePill state="running" />
          </DemoCard>
          <DemoCard title="Stopped" code={`state="stopped"`} caption="Stopped variant.">
            <StatePill state="stopped" />
          </DemoCard>
          <DemoCard title="Starting" code={`state="starting"`} caption="Starting variant.">
            <StatePill state="starting" />
          </DemoCard>
          <DemoCard title="Unknown / empty" code={`state=""`} caption="Empty value variant.">
            <StatePill state="" />
          </DemoCard>
        </div>
      </div>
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
          "Background-failure strips: error with detail and retry, error without an action, a disabled Retrying… state, and the empty reserved slot. Clicking Try again records one call in Actions.",
      },
    },
  },
  render: (args) => (
    <div className="demo-stack">
      <BehaviorRules rules={storyRules.statusStrip} />
      <DemoCard
        title="Error with detail and retry"
        code="StatusStrip + actionLabel"
        stack
        caption="Retry button calls `onAction`, logged to Actions."
      >
        <StatusStripComponent {...args} />
      </DemoCard>
      <DemoCard
        title="Error without action"
        code="StatusStrip (no action)"
        stack
        caption="Strip with sentence and detail only."
      >
        <StatusStripComponent detail="Timed out while stopping web.">
          Couldn’t stop web.
        </StatusStripComponent>
      </DemoCard>
      <DemoCard
        title="Retrying"
        code="StatusStrip disabled"
        stack
        caption="Disabled action labeled Retrying…."
      >
        <StatusStripComponent actionLabel="Retrying…" disabled onAction={() => {}}>
          Couldn’t refresh your sandboxes.
        </StatusStripComponent>
      </DemoCard>
      <DemoCard
        title="Empty reserved slot"
        code="StatusStrip (no children)"
        stack
        caption="Empty render with a dashed outline for visibility."
      >
        <div className="strip-empty-demo">
          <StatusStripComponent />
        </div>
      </DemoCard>
    </div>
  ),
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole("button", { name: "Try again" }));
    await expect(args.onAction).toHaveBeenCalledTimes(1);
  },
};

function SandboxSunriseSample() {
  const [awake, setAwake] = useState(true);
  return (
    <div className="sunrise-sample">
      <BehaviorRules rules={storyRules.sandboxSunrise} />
      <DemoCard title="Dunes" code="<Dunes awake={awake} />" stack>
        <div className="sunrise-preview">
          <Dunes awake={awake} />
        </div>
      </DemoCard>
      <DemoCard
        title="State pill and toggle"
        code="StatePill · .btn.small"
        stack
        caption="StatePill and toggle button controlled by the same awake state."
      >
        <div className="actions sunrise-actions">
          <StatePill state={awake ? "running" : "stopped"} />
          <button
            type="button"
            className="btn small"
            aria-label={awake ? "Stop sandbox" : "Start sandbox"}
            onClick={() => setAwake(!awake)}
          >
            {awake ? "Stop" : "Start"}
          </button>
        </div>
      </DemoCard>
    </div>
  );
}

export const SandboxSunrise: StoryObj = {
  render: SandboxSunriseSample,
  parameters: {
    docs: {
      description: {
        story: "Interactive Dunes sunrise paired with a StatePill and a Stop/Start button.",
      },
    },
  },
};

export const Badges: StoryObj = {
  parameters: {
    docs: {
      description: {
        story:
          "Badge variants from `src/styles/badges.css`: neutral counts, accent type labels, green positive status such as Recommended, danger error or required labels, and bordered version pills. Each variant is labeled with its class and usage.",
      },
    },
  },
  render: () => (
    <div className="demo-grid">
      <DemoCard
        title="Count / neutral"
        code=".badge"
        caption="Quiet count or metadata chip used beside headings and list sections."
      >
        <span className="badge">12</span>
      </DemoCard>
      <DemoCard
        title="Accent / type"
        code=".badge.accent"
        caption="Warm clay tint for type labels such as Agent or kit references."
      >
        <span className="badge accent">Agent</span>
      </DemoCard>
      <DemoCard
        title="Success / Recommended"
        code=".badge.green"
        caption="Green positive status for recommended agents and completed customization."
      >
        <span className="badge green">Recommended</span>
      </DemoCard>
      <DemoCard
        title="Danger / required"
        code=".badge.danger"
        caption="Red tint for error and required labels such as Required or invalid configuration."
      >
        <span className="badge danger">Required</span>
      </DemoCard>
      <DemoCard
        title="Version pill"
        code=".badge.pill"
        caption="Bordered rounded pill for versions and selectable-looking metadata."
      >
        <span className="badge pill">v4.0.0</span>
      </DemoCard>
    </div>
  ),
};

function FieldsSample() {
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
  const [search, setSearch] = useState("");

  return (
    <div className="demo-stack">
      <BehaviorRules rules={storyRules.fields} />
      <div className="field-demo-grid">
        <DemoCard
          title="Text field"
          code="TextField"
          stack
          caption="Labeled text input with help text and cliNameCheck validation."
        >
          <TextField
            label="Sandbox name"
            value={name}
            placeholder="Sandbox name"
            validate={validateWith(cliNameCheck)}
            onChange={(event) => setName(event.target.value)}
            help="Displayed as the sandbox name in lists and the inspector."
          />
        </DemoCard>
        <DemoCard
          title="Select field"
          code="SelectField"
          stack
          caption="App-styled select inside the labeled field layout."
        >
          <SelectField
            label="Agent"
            value={agent}
            onChange={(event) => setAgent(event.target.value)}
          >
            <option value="shell">Shell</option>
            <option value="claude-code">Claude Code</option>
            <option value="codex">Codex</option>
          </SelectField>
        </DemoCard>
        <DemoCard
          title="Text area"
          code="TextAreaField"
          stack
          caption="Multi-line field with a fixed row count and vertical resize."
        >
          <TextAreaField
            label="Notes"
            rows={3}
            value={note}
            placeholder="Optional launch notes"
            onChange={(event) => setNote(event.target.value)}
          />
        </DemoCard>
        <DemoCard
          title="Auto-growing JSON"
          code="TextAreaField autoGrow mono maxRows={10}"
          stack
          caption="Monospaced auto-growing JSON textarea."
        >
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
            help="JSON array of trusted kit source prefixes."
            onChange={(event) => setSources(event.target.value)}
          />
        </DemoCard>
        <DemoCard
          title="Path field"
          code="PathField"
          stack
          caption="Path row with Browse button; the native picker is omitted in browser Storybook."
        >
          <PathField
            label="Workspace folder"
            value={workspace}
            onChange={(event) => setWorkspace(event.target.value)}
            onBrowse={() => {}}
          />
        </DemoCard>
        <DemoCard
          title="Checkbox field"
          code="CheckboxField"
          stack
          caption="Native checkbox row with a label."
        >
          <CheckboxField
            label="Clone mode"
            checked={checked}
            onChange={(event) => setChecked(event.target.checked)}
          />
        </DemoCard>
        <DemoCard
          title="Radio field"
          code="RadioField"
          stack
          caption="Native radio row with a label."
        >
          <RadioField
            name="fields-example"
            label="Read-only"
            checked={readOnly}
            onChange={(event) => setReadOnly(event.target.checked)}
          />
        </DemoCard>
        <DemoCard
          title="Switch field"
          code="SwitchField"
          stack
          caption="Toggle row with a visible label."
        >
          <SwitchField
            label="Enabled"
            checked={enabled}
            onChange={setEnabled}
            className="provider-toggle"
          />
        </DemoCard>
        <DemoCard
          title="Secret field"
          code="SecretField"
          stack
          caption="Masked API key input with the reveal toggle."
        >
          <SecretField
            label="API key"
            value={secret}
            onChange={(event) => setSecret(event.target.value)}
            help="Used to authenticate with the provider."
          />
        </DemoCard>
        <DemoCard
          title="Combobox"
          code="Combobox"
          stack
          caption="Combobox inside a labeled field layout."
        >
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
        </DemoCard>
        <DemoCard
          title="Search field"
          code="SearchField wide"
          stack
          wide
          caption="Full-width wide search field."
        >
          <SearchField
            value={search}
            onChange={setSearch}
            placeholder="Search sandboxes…"
            label="Search sandboxes"
            wide
          />
        </DemoCard>
      </div>
    </div>
  );
}

export const Fields: StoryObj = {
  render: FieldsSample,
  parameters: {
    docs: {
      description: {
        story:
          "The field control set: labeled text and textarea fields, auto-growing JSON, path picker, select, checkbox, radio, switch, secret, combobox, and wide search, all interactive with their variants labeled.",
      },
    },
  },
};

export const LockedFields: StoryObj = {
  parameters: {
    docs: {
      description: {
        story:
          "Read-only values remain selectable. Disabled inputs, reveal buttons and pickers cannot change a pending form.",
      },
    },
  },
  render: () => (
    <div className="demo-grid">
      <DemoCard title="Read only" code="readOnly" stack>
        <TextField label="Sandbox" defaultValue="web" readOnly />
        <TextAreaField label="Environment" defaultValue="agent: shell" readOnly mono />
      </DemoCard>
      <DemoCard title="Disabled inputs" code="disabled" stack>
        <TextField label="Repository" disabled defaultValue="example/tools" />
        <TextAreaField label="Arguments" disabled defaultValue="--silent" />
        <PathField
          label="Workspace"
          defaultValue="/home/user/web"
          disabled
          browseDisabled
          onBrowse={fn()}
        />
        <SecretField label="New value" disabled defaultValue="synthetic" />
      </DemoCard>
      <DemoCard title="Disabled menus" code="disabled" stack>
        <SelectField label="Version" disabled>
          <option>Latest</option>
        </SelectField>
        <Combobox
          label="Scope"
          placeholder="Scope"
          disabled
          value="global"
          options={["global"]}
          onChange={fn()}
        />
      </DemoCard>
      <DemoCard title="Disabled choices" code="disabled" stack>
        <CheckboxField label="Clone mode" disabled defaultChecked />
        <RadioField label="Main workspace" disabled />
        <SwitchField label="Enabled" disabled checked={false} onChange={fn()} />
      </DemoCard>
    </div>
  ),
};

export const FieldFeedback: StoryObj = {
  parameters: {
    docs: {
      description: {
        story:
          "Immediate feedback from a caller, including messages on checkbox and radio controls, invalid paths, masked values and custom text.",
      },
    },
  },
  render: () => (
    <div className="demo-grid">
      <DemoCard title="Accepted choice" code="validation · valid" stack>
        <CheckboxField
          label="Enable discovery"
          defaultChecked
          validation={{ state: "valid", message: "Provider enabled." }}
        />
      </DemoCard>
      <DemoCard title="Missing choice" code="validation · invalid" stack>
        <RadioField
          label="Main workspace"
          validation={{ state: "invalid", message: "Choose a workspace." }}
        />
      </DemoCard>
      <DemoCard title="Invalid path" code="PathField" stack>
        <PathField
          label="Host folder"
          defaultValue="relative"
          validation={{ state: "invalid", message: "Enter an absolute path." }}
          onBrowse={fn()}
        />
      </DemoCard>
      <DemoCard title="Missing secret" code="SecretField" stack>
        <SecretField
          label="New value"
          validation={{ state: "invalid", message: "Enter a new value." }}
        />
      </DemoCard>
      <DemoCard title="Unknown scope" code="Combobox" stack>
        <Combobox
          label="Scope"
          placeholder="Scope"
          value="bad scope"
          onChange={fn()}
          options={["global"]}
          validation={{ state: "invalid", message: "Spaces are not allowed." }}
        />
      </DemoCard>
    </div>
  ),
};

function ValidationStatesSample() {
  const [validName, setValidName] = useState("web-app");
  const [port, setPort] = useState("70000");
  const [required, setRequired] = useState("");
  const [url, setUrl] = useState("mcp.example.com");
  const [json, setJson] = useState('{"sandboxes": }');
  const [pattern, setPattern] = useState("1.2.3");
  const [choice, setChoice] = useState("");
  const [quietName, setQuietName] = useState("web-app");

  return (
    <div className="demo-stack">
      <BehaviorRules rules={storyRules.validationStates} />
      <div className="field-demo-grid">
        <DemoCard
          title="Green border"
          code="valid"
          stack
          caption="Live cliNameCheck validation with showValidation."
        >
          <TextField
            label="Valid name"
            value={validName}
            validate={validateWith(cliNameCheck)}
            showValidation
            onChange={(event) => setValidName(event.target.value)}
          />
        </DemoCard>
        <DemoCard
          title="Range check"
          code="invalid"
          stack
          caption="Out-of-range port specimen checked by portCheck."
        >
          <TextField
            label="Invalid port"
            value={port}
            validate={validateWith(portCheck)}
            showValidation
            onChange={(event) => setPort(event.target.value)}
          />
        </DemoCard>
        <DemoCard title="Required" code="invalid" stack caption="Empty required field specimen.">
          <TextField
            label="Required value"
            value={required}
            validate={requiredValue}
            showValidation
            onChange={(event) => setRequired(event.target.value)}
          />
        </DemoCard>
        <DemoCard
          title="URL format"
          code="invalid"
          stack
          caption="Incomplete URL specimen checked by urlCheck."
        >
          <TextField
            label="Invalid URL"
            value={url}
            validate={validateWith((value) => urlCheck(value, "server URL"))}
            showValidation
            onChange={(event) => setUrl(event.target.value)}
          />
        </DemoCard>
        <DemoCard
          title="JSON syntax"
          code="invalid"
          stack
          caption="Malformed JSON textarea specimen."
        >
          <TextAreaField
            label="Invalid JSON"
            rows={2}
            value={json}
            validate={validateWith((value) => {
              try {
                JSON.parse(value);
                return null;
              } catch {
                return "Enter valid JSON.";
              }
            })}
            showValidation
            onChange={(event) => setJson(event.target.value)}
          />
        </DemoCard>
        <DemoCard
          title="Pattern with help"
          code="invalid + help"
          stack
          caption="Kit pattern validator shown with help text."
        >
          <TextField
            label="Kit pattern"
            value={pattern}
            validate={validateWith((value) =>
              /^v\d+\.\d+\.\d+$/.test(value.trim())
                ? null
                : "Use a value that matches this setting’s pattern.",
            )}
            showValidation
            help="Enter a version starting with v, such as v1.2.3."
            onChange={(event) => setPattern(event.target.value)}
          />
        </DemoCard>
        <DemoCard
          title="Required select"
          code="invalid"
          stack
          caption="Required SelectField with an inline message."
        >
          <SelectField
            label="Required choice"
            value={choice}
            validate={validateWith((value) => (value ? null : "Choose an agent."))}
            showValidation
            onChange={(event) => setChoice(event.target.value)}
          >
            <option value="">Choose a value</option>
            <option value="shell">Shell</option>
          </SelectField>
        </DemoCard>
        <DemoCard
          title="Quiet before edit"
          code="showValidation omitted"
          stack
          caption="Prefilled field without showValidation."
        >
          <TextField
            label="Quiet prefilled name"
            value={quietName}
            validate={validateWith(cliNameCheck)}
            help="Prefilled as web-app."
            onChange={(event) => setQuietName(event.target.value)}
          />
        </DemoCard>
      </div>
    </div>
  );
}

export const ValidationStates: StoryObj = {
  render: ValidationStatesSample,
  parameters: {
    docs: {
      description: {
        story:
          "Interactive valid, invalid, required, URL, JSON, pattern, select, and quiet prefilled validation states, each with its field type and feedback labeled.",
      },
    },
  },
};

function OpenSelectSample() {
  const [agent, setAgent] = useState("shell");
  return (
    <div className="demo-stack">
      <BehaviorRules rules={storyRules.openSelect} />
      <DemoCard
        title="Custom select"
        code="SelectField"
        stack
        caption="Custom SelectField with help text and the listbox closed."
      >
        <SelectField
          label="Agent"
          value={agent}
          onChange={(event) => setAgent(event.target.value)}
          help="Choose which agent runs inside the sandbox."
        >
          <option value="shell">Shell</option>
          <option value="claude-code" disabled>
            Claude Code
          </option>
          <option value="codex">Codex</option>
        </SelectField>
      </DemoCard>
    </div>
  );
}

export const OpenSelect: StoryObj = {
  render: OpenSelectSample,
  parameters: {
    docs: {
      description: {
        story:
          "Shows the custom SelectField listbox opening from its trigger. The play function verifies the expanded state, option count, and selected option.",
      },
    },
  },
  play: async ({ canvas, canvasElement, userEvent }) => {
    const trigger = canvas.getByRole("combobox", { name: /^Agent\b/ });
    await expect(trigger).toHaveAttribute("aria-expanded", "false");
    await userEvent.click(trigger);
    const listbox = await within(canvasElement.ownerDocument.body).findByRole("listbox", {
      name: "Agent",
    });
    await expect(trigger).toHaveAttribute("aria-expanded", "true");
    await expect(within(listbox).getAllByRole("option")).toHaveLength(3);
    await expect(within(listbox).getByRole("option", { name: "Claude Code" })).toHaveAttribute(
      "aria-disabled",
      "true",
    );
    await expect(within(listbox).getByRole("option", { name: "Shell" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
  },
};

export const EmptySelect: StoryObj = {
  parameters: {
    docs: {
      description: {
        story: "An empty list shows a disabled placeholder rather than a selectable value.",
      },
    },
  },
  render: () => (
    <DemoCard title="No options" code="SelectField" stack>
      <SelectField label="Version" />
    </DemoCard>
  ),
  async play({ canvas, canvasElement, userEvent }) {
    await userEvent.click(canvas.getByRole("combobox", { name: /^Version/ }));
    const empty = await within(canvasElement.ownerDocument.body).findByRole("option", {
      name: "No options",
    });
    await expect(empty).toHaveAttribute("aria-disabled", "true");
  },
};

function ChoiceCardsSample() {
  const [choice, setChoice] = useState("mixin");
  const [tools, setTools] = useState<string[]>(["playwright"]);
  const toggle = (name: string) =>
    setTools((current) =>
      current.includes(name) ? current.filter((item) => item !== name) : [...current, name],
    );
  return (
    <div className="demo-stack">
      <BehaviorRules rules={storyRules.choiceCards} />
      <section className="demo-section" aria-labelledby="choice-kind-title">
        <div className="demo-section-head">
          <h3 className="demo-section-title" id="choice-kind-title">
            Kit kind
          </h3>
          <p className="demo-caption">Radio cards for choosing one kit kind.</p>
        </div>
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
      </section>
      <section className="demo-section" aria-labelledby="choice-tools-title">
        <div className="demo-section-head">
          <h3 className="demo-section-title" id="choice-tools-title">
            Additional tools
          </h3>
          <p className="demo-caption">Checkbox card for toggling an additional tool.</p>
        </div>
        <div className="options choice-tool-options" role="group" aria-label="Additional tools">
          <OptionCard
            type="checkbox"
            checked={tools.includes("playwright")}
            onChange={() => toggle("playwright")}
            title={<strong>Playwright</strong>}
            description="Browser automation for UI checks."
          />
          <OptionCard
            type="checkbox"
            checked={false}
            disabled
            onChange={fn()}
            title="Unavailable tool"
          />
          <OptionCard
            variant="tool"
            checked={tools.includes("node")}
            onChange={() => toggle("node")}
          >
            <span className="tool-check" aria-hidden="true">
              {tools.includes("node") && <Icon name="check" />}
            </span>
            <span className="tool-option-body">
              <strong>Node.js / PNPM</strong>
              <span className="help">Compact tool card</span>
            </span>
          </OptionCard>
        </div>
      </section>
    </div>
  );
}

export const ChoiceCards: StoryObj = {
  render: ChoiceCardsSample,
  parameters: {
    docs: {
      description: {
        story:
          "Selectable option cards showing a radio group for kit kind and a checkbox card for an additional tool.",
      },
    },
  },
};

function SearchSample() {
  const [compact, setCompact] = useState("");
  const [wide, setWide] = useState("");
  return (
    <div className="demo-stack">
      <DemoCard
        title="Compact search"
        code="SearchField"
        stack
        caption="Default compact pill used in list headers such as SandboxList, TemplatesPage, and McpServersPage."
      >
        <SearchField
          value={compact}
          onChange={setCompact}
          placeholder="Search sandboxes…"
          label="Search sandboxes"
        />
      </DemoCard>
      <DemoCard
        title="Wide search"
        code="SearchField wide"
        stack
        caption="Full-width `wide` variant used in catalog, toolbar, pane, and dialog headers."
      >
        <SearchField
          value={wide}
          onChange={setWide}
          placeholder="Search by name or tool…"
          label="Search catalog"
          wide
        />
      </DemoCard>
    </div>
  );
}

export const Search: StoryObj = {
  render: SearchSample,
  parameters: {
    docs: {
      description: {
        story:
          "Both SearchField layouts: the default compact pill for list headers and `wide` for catalog, toolbar, pane, and dialog filters.",
      },
    },
  },
};

function ScopeComboboxSample({ rules, caption }: { rules: readonly string[]; caption?: string }) {
  const [value, setValue] = useState("");
  return (
    <div className="demo-stack">
      <BehaviorRules rules={rules} />
      <DemoCard
        title="Filterable combobox"
        code="Combobox"
        stack
        caption={caption ?? "Filterable combobox with the app-styled popup closed."}
      >
        <Combobox
          value={value}
          onChange={setValue}
          label="Scope"
          placeholder="Choose scope"
          options={["global", "web", "experiments"]}
          emptyHint="Type a new sandbox name."
        />
      </DemoCard>
    </div>
  );
}

export const ScopeCombobox: StoryObj = {
  name: "Combobox",
  render: () => <ScopeComboboxSample rules={storyRules.comboboxClosed} />,
  parameters: {
    docs: {
      description: {
        story:
          "The filterable Combobox in its closed state, showing the app-styled input and chevron.",
      },
    },
  },
};

export const OpenCombobox: StoryObj = {
  // Render through an inline arrow so Storybook does not treat this story as an alias of the exported ScopeCombobox story.
  render: () => (
    <ScopeComboboxSample
      rules={storyRules.comboboxOpen}
      caption="The play function opens the option list."
    />
  ),
  parameters: {
    docs: {
      description: {
        story:
          "The play function opens the combobox and checks that all three options render in the listbox.",
      },
    },
  },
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
  name: "Info Tip",
  parameters: {
    docs: {
      description: {
        story:
          "An inline InfoTip specimen; the play function focuses the trigger and checks the visible bubble.",
      },
    },
  },
  render: () => (
    <div className="demo-stack">
      <BehaviorRules rules={storyRules.infoTip} />
      <DemoCard title="Inline explanation" code="InfoTip" caption="Info icon beside a label.">
        <span>Recommended</span>
        <InfoTip label="Shell lets you choose the tools for your environment." />
      </DemoCard>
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

export const NoSuggestions: StoryObj = {
  render: () => (
    <ScopeComboboxSample
      rules={storyRules.comboboxClosed}
      caption="Custom text remains editable when nothing matches."
    />
  ),
  parameters: {
    docs: {
      description: { story: "The optional empty hint appears in place of unmatched options." },
    },
  },
  async play({ canvas, canvasElement, userEvent }) {
    const scope = canvas.getByRole("combobox", { name: "Scope" });
    await userEvent.type(scope, "other");
    const hint = await within(canvasElement.ownerDocument.body).findByRole("option", {
      name: "Type a new sandbox name.",
    });
    await expect(hint).toHaveAttribute("aria-disabled", "true");
    await userEvent.keyboard("{ArrowDown}{Enter}");
    await expect(scope).toHaveValue("other");
    await expect(scope).not.toHaveAttribute("aria-activedescendant");
  },
};

export const Banners: StoryObj = {
  parameters: {
    docs: {
      description: {
        story:
          "Informational setup banner and ErrorBanner alert. ErrorBanner exposes title, body, and an optional retry action through actionLabel and onAction.",
      },
    },
  },
  render: () => (
    <div className="demo-grid">
      <DemoCard
        title="Setup notice"
        code=".banner"
        stack
        caption="Warm sand informational banner for guidance that does not need an error treatment."
      >
        <div className="banner">Finish setting up Sandy to create sandboxes.</div>
      </DemoCard>
      <DemoCard
        title="Error banner"
        code="ErrorBanner → .banner.error"
        stack
        caption="Bold title, explanatory body, and an optional retry button wired through actionLabel and onAction."
      >
        <ErrorBanner
          title="Couldn’t refresh your sandboxes."
          actionLabel="Try again"
          onAction={() => {}}
        >
          <p>Could not reach the sandbox daemon.</p>
        </ErrorBanner>
      </DemoCard>
      <DemoCard title="Polite status" code='role="status" · focusable' stack>
        <ErrorBanner role="status" focusable title="Some checks are unavailable.">
          <p>Saved information is still available.</p>
        </ErrorBanner>
      </DemoCard>
      <DemoCard title="Retry pending" code="disabled" stack>
        <ErrorBanner
          title="Couldn’t load the list."
          disabled
          actionLabel="Retrying…"
          onAction={fn()}
        >
          <p>Waiting for the service.</p>
        </ErrorBanner>
      </DemoCard>
    </div>
  ),
};

export const Console: StoryObj<typeof LaunchConsole> = {
  name: "Launch Console",
  args: { phase: { kind: "starting" }, lines: ["Preparing web", "Starting sandbox…"] },
  parameters: {
    docs: {
      description: {
        story:
          "LaunchConsole with a phase status line and sample streamed sbx output. Use Controls to change phase or lines.",
      },
    },
  },
  render: (args) => (
    <div className="demo-stack">
      <BehaviorRules rules={storyRules.launchConsole} />
      <DemoCard
        title="Phase header and streamed log"
        code="LaunchConsole"
        stack
        caption="Phase header and sample streamed log; change phase or lines in Controls."
      >
        <LaunchConsole {...args} />
      </DemoCard>
    </div>
  ),
};

const phases = {
  preparing: { kind: "preparing" },
  authorizing: { kind: "authorizing" },
  creating: { kind: "creating" },
  starting: { kind: "starting" },
  output: { kind: "output", text: "Starting web…" },
  ready: { kind: "ready" },
} satisfies Record<LaunchProgress["kind"], LaunchProgress>;

export const LaunchPhases: StoryObj = {
  parameters: {
    docs: {
      description: {
        story:
          "Every launch phase, including waiting for output, output without a status line, completion and retained diagnostics after failure.",
      },
    },
  },
  render: () => (
    <div className="demo-grid">
      {Object.values(phases).map((phase) => (
        <DemoCard title={phase.kind} key={phase.kind} code={`kind="${phase.kind}"`} stack>
          <LaunchConsole
            phase={phase}
            label={`${phase.kind} output`}
            lines={phase.kind === "output" ? [phase.text] : []}
          />
        </DemoCard>
      ))}
      <DemoCard title="Retained log" code="phase={null}" stack>
        <LaunchConsole lines={["Image unavailable.", "", "Retrying…"]} />
      </DemoCard>
    </div>
  ),
};

export const Progress: StoryObj = {
  parameters: {
    docs: {
      description: {
        story:
          "Three loading indicators: an inline spinner with a status line, a determinate progress-track at 65 of 100, and skeleton placeholder rows.",
      },
    },
  },
  render: () => (
    <div className="demo-grid three">
      <DemoCard
        title="Status line spinner"
        code=".statusline · .spinner"
        stack
        caption="Indeterminate busy state paired with a text label; the spinner itself is decorative."
      >
        <div className="statusline">
          <span className="spinner" aria-hidden="true" />
          <span>Downloading…</span>
        </div>
      </DemoCard>
      <DemoCard
        title="Determinate progress"
        code=".progress-track"
        stack
        caption="Native progress element at value 65 of max 100, labeled Download progress for assistive technology."
      >
        <progress className="progress-track" value={65} max={100} aria-label="Download progress" />
      </DemoCard>
      <DemoCard
        title="Skeleton loading rows"
        code=".skeleton · .bone"
        stack
        caption="Placeholder rows for first list loads, matching a face tile plus two text lines."
      >
        <div className="skeleton" aria-hidden="true">
          <div className="bone face" />
          <div>
            <div className="bone line" />
            <div className="bone line short" />
          </div>
        </div>
      </DemoCard>
    </div>
  ),
};

function NotificationsSample() {
  const [success, setSuccess] = useState(true);
  const [error, setError] = useState(true);
  return (
    <div className="demo-stack">
      <BehaviorRules rules={storyRules.notifications} />
      <div className="demo-grid">
        <DemoCard
          title="Success toast"
          code="Toast"
          caption="Inline Toast specimen with dismiss control."
        >
          {success ? (
            <Toast
              notice={{ kind: "success", text: "Stopped web." }}
              onDismiss={() => setSuccess(false)}
            />
          ) : (
            <span className="demo-caption">Dismissed. Restore it below.</span>
          )}
        </DemoCard>
        <DemoCard
          title="Error toast host"
          code="ToastHost"
          stack
          caption="ToastHost inside a bounded preview stage."
        >
          <div className="notification-stage">
            {error ? (
              <ToastHost
                notice={{ kind: "error", text: "Couldn’t restart experiments." }}
                onDismiss={() => setError(false)}
              />
            ) : (
              <span className="demo-caption">Dismissed. Restore it below.</span>
            )}
          </div>
        </DemoCard>
      </div>
      {(!success || !error) && (
        <div className="actions">
          <button
            type="button"
            className="btn small"
            onClick={() => {
              setSuccess(true);
              setError(true);
            }}
          >
            Show notifications again
          </button>
        </div>
      )}
    </div>
  );
}

export const Notifications: StoryObj = {
  render: NotificationsSample,
  parameters: {
    docs: {
      description: {
        story:
          "Inline success Toast and error Toast through ToastHost in a bounded preview stage, with dismiss and Show notifications again controls.",
      },
    },
  },
};

export const PageHeading: StoryObj<typeof PageHead> = {
  args: { title: "Templates", subtitle: "Saved environments" },
  parameters: {
    docs: {
      description: {
        story:
          "PageHead title block with subtitle and trailing action. Edit title and subtitle in Controls; the action slot accepts any control.",
      },
    },
  },
  render: (args) => (
    <DemoCard
      title="Page header with action"
      code="PageHead"
      stack
      caption="Renders the page title, optional subtitle status line, and trailing action. Edit title and subtitle in Controls; the action handler is omitted in this browser-only Storybook demo."
    >
      <PageHead
        {...args}
        action={
          <button type="button" className="btn primary">
            Create template
          </button>
        }
      />
    </DemoCard>
  ),
};

export const HeaderVariants: StoryObj = {
  parameters: {
    docs: {
      description: {
        story:
          "Minimal and contextual pane headers, including the scrolled divider, disabled navigation and live subtitle.",
      },
    },
  },
  render: () => (
    <div className="demo-stack">
      <DemoCard title="Title only" code="PageHead" stack>
        <PageHead title="Templates" />
      </DemoCard>
      <DemoCard title="Secondary heading" code="PaneHeader · h2" stack>
        <PaneHeader
          label="Secrets"
          backLabel="Settings"
          onBack={fn()}
          active={false}
          headingLevel={2}
        />
      </DemoCard>
      <DemoCard title="Scrolled and busy" code="PaneHeader · h1" stack>
        <PaneHeader
          label="Creating web"
          backLabel="Templates"
          context="Launch template"
          onBack={fn()}
          active={false}
          headingLevel={1}
          scrolled
          backDisabled
          subtitle="Preparing the sandbox…"
          subtitleRole="status"
          leading={<Avatar name="web" />}
        />
      </DemoCard>
    </div>
  ),
};

export const DetailPane: StoryObj = {
  parameters: {
    docs: {
      description: {
        story:
          "Full-window Pane shown inside a framed stage with header, back link, Edit action, and label/value details.",
      },
    },
  },
  render: () => (
    <div className="demo-stack">
      <BehaviorRules rules={storyRules.detailPane} />
      <DemoCard
        title="Detail pane"
        code="Pane"
        stack
        caption="Header: back link (Templates), title (Web app), and trailing Edit action; body: label/value details."
      >
        <div className="pane-demo">
          <Pane
            label="Web app"
            backLabel="Templates"
            onBack={() => {}}
            actions={
              <button type="button" className="btn">
                Edit
              </button>
            }
          >
            <dl className="details">
              <dt>Agent</dt>
              <dd>claude</dd>
              <dt>Workspace</dt>
              <dd>
                <code>/home/user/projects/web</code>
              </dd>
              <dt>State</dt>
              <dd>Running</dd>
            </dl>
          </Pane>
        </div>
      </DemoCard>
    </div>
  ),
};

export const Splash: StoryObj = {
  parameters: {
    docs: {
      description: {
        story:
          "A bounded 300×300 preview of BootSplash inside a demo card; the real app shows the splash full-window during startup.",
      },
    },
  },
  render: () => (
    <div className="demo-stack">
      <BehaviorRules rules={storyRules.splash} />
      <DemoCard
        title="Boot splash"
        code="BootSplash"
        stack
        caption="Bounded 300×300 preview of the startup graphic and status text."
      >
        <div className="splash-preview">
          <BootSplash />
        </div>
      </DemoCard>
    </div>
  ),
};

export const TransparentSplash: StoryObj = {
  globals: { viewport: { value: "splash" } },
  parameters: {
    docs: {
      description: {
        story:
          "The frameless splash window at its native 300 × 300 size. Root transparency is isolated in its own iframe.",
      },
      story: { inline: false, height: "300px" },
    },
  },
  render: () => <BootSplash transparent />,
};
