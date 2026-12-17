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
    (Story) => (
      <div className="sample">
        <Story />
      </div>
    ),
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
  "bucket",
];

export const Avatars: StoryObj<typeof Avatar> = {
  args: { name: "web" },
  parameters: {
    docs: {
      description: {
        story:
          "Name-derived sandbox avatars. Each name hashes deterministically to one of 25 glyphs and eight tints and nothing is stored, so renaming changes the tile. Edit the controlled name in Controls and compare it with the labeled sample grid.",
      },
    },
  },
  render: ({ name }) => {
    const { glyph, palette } = avatarStyle(name);
    return (
      <div className="demo-stack">
        <DemoCard
          title="Controlled sample"
          code="args.name"
          caption="Edit name in Controls. The glyph and tint are hashed from the name; renaming changes the tile."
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
          caption="Each tile is labeled with the exact name that produces its glyph and tint. A grid keeps 25+ names legible while wrapping responsively."
        >
          <div className="avatar-specimen-grid">
            {avatarSamples.map((sample) => (
              <div className="avatar-specimen" key={sample}>
                <Avatar name={sample} />
                <code>{sample}</code>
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
          "Sandbox lifecycle pills. Every pill always carries a text label; color and the status dot only reinforce it. The top card follows `state` from Controls, while the grid below shows every canonical state including empty/Unknown.",
      },
    },
  },
  render: ({ state }) => (
    <div className="demo-stack">
      <DemoCard
        title="Controlled sample"
        code={`state=${JSON.stringify(state)}`}
        caption="Follows the state arg from Controls. Any string renders with its own text label; an empty value renders Unknown."
      >
        <StatePill state={state} />
      </DemoCard>
      <div className="demo-section">
        <h3 className="demo-section-title">All states</h3>
        <div className="demo-grid state-grid">
          <DemoCard
            title="Running"
            code={`state="running"`}
            caption="Green tint reinforces the Running text."
          >
            <StatePill state="running" />
          </DemoCard>
          <DemoCard
            title="Stopped"
            code={`state="stopped"`}
            caption="Neutral tint; the label names the state."
          >
            <StatePill state="stopped" />
          </DemoCard>
          <DemoCard
            title="Starting"
            code={`state="starting"`}
            caption="Warm sand tint while the CLI reports a transition."
          >
            <StatePill state="starting" />
          </DemoCard>
          <DemoCard
            title="Unknown / empty"
            code={`state=""`}
            caption="Empty or unknown values render Unknown."
          >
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
          "Error strips for background failures: error with detail and a mocked retry action, error without an action, the disabled Retrying… state shown while a refresh is in flight, and the empty reserved slot that keeps layout stable. Clicking Try again records one call in Actions.",
      },
    },
  },
  render: (args) => (
    <div className="demo-stack">
      <DemoCard
        title="Error with detail and retry"
        code="StatusStrip + actionLabel"
        stack
        caption="Shows the sentence, clamped detail, and retry button. Clicking Try again calls onAction, logged to Actions."
      >
        <StatusStripComponent {...args} />
      </DemoCard>
      <DemoCard
        title="Error without action"
        code="StatusStrip (no action)"
        stack
        caption="Detail is clamped to one line; the full text is available in the title attribute on hover."
      >
        <StatusStripComponent detail="Timed out while stopping web.">
          Couldn’t stop web.
        </StatusStripComponent>
      </DemoCard>
      <DemoCard
        title="Retrying"
        code="StatusStrip disabled"
        stack
        caption="While a refresh is in flight, the action reads Retrying… and stays disabled until the read finishes."
      >
        <StatusStripComponent actionLabel="Retrying…" disabled onAction={() => {}}>
          Couldn’t refresh your sandboxes.
        </StatusStripComponent>
      </DemoCard>
      <DemoCard
        title="Empty reserved slot"
        code="StatusStrip (no children)"
        stack
        caption="Renders only the 36px reserved slot (outlined here) so content below never shifts when a strip appears or clears."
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
      <DemoCard title="Dunes" code="<Dunes awake={awake} />" stack>
        <div className="sunrise-preview">
          <Dunes awake={awake} />
        </div>
      </DemoCard>
      <DemoCard
        title="State pill and toggle"
        code="StatePill · .btn.small"
        stack
        caption="Running keeps the sun above the ridge; Stop lowers it below the dunes and updates the StatePill. The transition is removed when prefers-reduced-motion is set."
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
        story:
          "Interactive Dunes sunrise paired with a StatePill and Stop/Start toggle. Running keeps the sun above the ridge; stopped lowers it below the dunes. Reduced-motion settings remove the sun transition.",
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
    <div className="field-demo-grid">
      <DemoCard
        title="Text field"
        code="TextField"
        stack
        caption="Validates live after the first edit; prefilled values stay calm until touched."
      >
        <TextField
          label="Sandbox name"
          value={name}
          placeholder="Sandbox name"
          validate={validateWith(cliNameCheck)}
          onChange={(event) => setName(event.target.value)}
          help="Start with a letter or number. Dots, underscores, and hyphens are allowed."
        />
      </DemoCard>
      <DemoCard
        title="Select field"
        code="SelectField"
        stack
        caption="App-styled listbox; the native select stays in the form for labels, submission, and automation."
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
        caption="Grows with content up to ten rows, then scrolls; monospace styling and validation run on edit."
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
          help="Grows with the value and scrolls after ten rows."
          onChange={(event) => setSources(event.target.value)}
        />
      </DemoCard>
      <DemoCard
        title="Path field"
        code="PathField"
        stack
        caption="Text input paired with a caller-supplied Browse picker button in one baseline. The native folder picker is omitted in this browser-only Storybook demo."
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
        caption="Boolean option backed by a native checkbox input."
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
        caption="Single choice in a group; give related radios the same name."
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
        caption="Immediate on/off toggle rendered as a button with role=switch."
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
        caption="Masked secret field with a reveal toggle; saved credentials remain write-only in your OS credential manager."
      >
        <SecretField
          label="API key"
          value={secret}
          onChange={(event) => setSecret(event.target.value)}
          help="Stored in your operating system’s credential manager."
        />
      </DemoCard>
      <DemoCard
        title="Combobox"
        code="Combobox"
        stack
        caption="Type to filter the options or accept a custom value; click or focus to open the app-styled popup."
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
        caption="Full-width search input with a leading magnifier and an accessible label."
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
  );
}

export const Fields: StoryObj = {
  render: FieldsSample,
  parameters: {
    docs: {
      description: {
        story:
          "The field control set: validation-aware text fields, app-styled select, text areas, auto-growing monospaced JSON, path picker, checkbox, radio, switch, masked secret, combobox, and wide search. All controls are interactive and labels stay associated with each control.",
      },
    },
  },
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
      <div className="demo-note">
        <strong>How validation appears</strong>
        <span>
          Validation-aware fields (text, textarea, select, combobox, path, and secret) show markers
          after the first edit or blur, or immediately when showValidation is set (for example after
          a submit attempt). A provided validation object displays immediately; fields using
          validate without showValidation stay quiet until edited or blurred. Checkbox, radio, and
          switch fields do not participate in validation.
        </span>
      </div>
      <div className="field-demo-grid">
        <DemoCard
          title="Green border"
          code="valid"
          stack
          caption="Live cliNameCheck validation with showValidation renders the valid border immediately; typing an invalid name switches to the alert message."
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
          caption="portCheck rejects values outside 1–65535 with an alert message; edit the value to see the state update live."
        >
          <TextField
            label="Invalid port"
            value={port}
            validate={validateWith(portCheck)}
            showValidation
            onChange={(event) => setPort(event.target.value)}
          />
        </DemoCard>
        <DemoCard
          title="Required"
          code="invalid"
          stack
          caption="requiredValue flags an empty field with the Enter a value message; entering text clears it."
        >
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
          caption="urlCheck requires a complete http:// or https:// URL; edit the value to see it validate live."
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
          caption="A custom validator reports JSON.parse failures; edit the textarea to see live feedback."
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
          caption="A live validator shows the pattern message beside the help text; enter v1.2.3 to turn the field valid."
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
          caption="Validation applies to the custom select trigger with the same feedback line; choose Shell to clear the error."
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
          caption="A prefilled field without showValidation stays calm: no border tint or message until the first edit or blur; edit or blur it to see validation appear."
        >
          <TextField
            label="Quiet prefilled name"
            value={quietName}
            validate={validateWith(cliNameCheck)}
            help="Prefilled as web-app; edit or blur the field to see validation appear."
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
          "Interactive valid, invalid, required, URL, JSON, pattern, and select validation states shown via `showValidation` or live validators, plus a quiet prefilled field that stays calm until edited or blurred. A provided validation object displays immediately, while fields using validate without showValidation wait for interaction.",
      },
    },
  },
};

function OpenSelectSample() {
  const [agent, setAgent] = useState("shell");
  return (
    <div className="demo-stack">
      <DemoCard
        title="Custom select"
        code="SelectField"
        stack
        caption="The visible listbox opens in a portal using Sandy’s surface, radius, and accent instead of native browser chrome. A hidden native select remains for form submission, labels, and automation."
      >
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
          "Shows the portaled custom SelectField listbox opening from its trigger. The play function checks the expanded state, option count, and selected option. Use a plain native select when no app styling, help text, or validation feedback is needed.",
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
    await expect(within(listbox).getByRole("option", { name: "Shell" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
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
      <section className="demo-section" aria-labelledby="choice-kind-title">
        <div className="demo-section-head">
          <h3 className="demo-section-title" id="choice-kind-title">
            Kit kind
          </h3>
          <p className="demo-caption">
            Radio cards (role radiogroup): choosing Agent deselects Mixin. The selected card shows
            the clay border and check mark while the native input stays in the DOM.
          </p>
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
          <p className="demo-caption">
            Checkbox card: Playwright toggles independently while keyboard focus and selected
            styling follow the shared option pattern.
          </p>
        </div>
        <div
          className="options choice-tool-options"
          role="group"
          aria-label="Additional tools"
        >
          <OptionCard
            type="checkbox"
            checked={tools.includes("playwright")}
            onChange={() => toggle("playwright")}
            title={<strong>Playwright</strong>}
            description="Browser automation for UI checks."
          />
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
          "Selectable option cards backed by hidden native radio and checkbox inputs. The radio group chooses one kit kind; the checkbox card toggles independently and keeps focus, hover, and selected styles.",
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
        caption="Default search pill used in list headers: SandboxList, TemplatesPage, McpServersPage, and the MixinStep tool picker. The magnifier is decorative and the input carries an accessible label."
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
        caption="Full-width search input used in catalog, toolbar, pane, and dialog headers: AgentStep, McpCatalog, Secrets, SandboxSettings, and AddSandboxMcpDialog. The pill shows focus via :focus-within."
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
          "Both SearchField layouts: the default compact pill for list headers and `wide` for catalog, toolbar, pane, and dialog filters. The magnifier is decorative; each input carries an accessible label and shows focus on the pill.",
      },
    },
  },
};

function ScopeComboboxSample({ caption }: { caption?: string }) {
  const [value, setValue] = useState("");
  return (
    <div className="demo-stack">
      <DemoCard
        title="Filterable combobox"
        code="Combobox"
        stack
        caption={
          caption ??
          "Filterable combobox shown closed. Click or focus to open the option popup; type to filter the list or enter a custom scope."
        }
      >
        <Combobox
          value={value}
          onChange={setValue}
          label="Scope"
          placeholder="Choose scope"
          options={["global", "web", "experiments"]}
        />
      </DemoCard>
    </div>
  );
}

export const ScopeCombobox: StoryObj = {
  render: () => <ScopeComboboxSample />,
  parameters: {
    docs: {
      description: {
        story:
          "Filterable Combobox in its closed state. Click or focus to open the options, type to filter, or accept a custom value.",
      },
    },
  },
};

export const OpenCombobox: StoryObj = {
  // Render through an inline arrow so Storybook does not treat this story as an alias of the exported ScopeCombobox story.
  render: () => (
    <ScopeComboboxSample
      caption="The play function clicks the input to open the portaled option list. Type to filter; arrow keys move, Enter picks, and Escape closes."
    />
  ),
  parameters: {
    docs: {
      description: {
        story:
          "Shows the portaled option list opening from the closed combobox. The play function opens it and checks the options; arrow keys move, Enter chooses, and Escape closes.",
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
  parameters: {
    docs: {
      description: {
        story:
          "Info icon tooltip shown on hover or keyboard focus. The bubble is portaled to the document body so it is not clipped; the play function focuses the trigger and checks the bubble.",
      },
    },
  },
  render: () => (
    <div className="demo-stack">
      <DemoCard
        title="Inline explanation"
        code="InfoTip"
        caption="Hover or focus the info icon to open the portaled bubble. Escape closes it, and the bubble is mounted on document.body so cards and scroll containers cannot clip it."
      >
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
    </div>
  ),
};

export const Console: StoryObj<typeof LaunchConsole> = {
  name: "Launch console",
  args: { phase: { kind: "starting" }, lines: ["Preparing web", "Starting sandbox…"] },
  parameters: {
    docs: {
      description: {
        story:
          "LaunchConsole with a phase status line and streamed sbx output. Use Controls to change phase or lines; the phase line hides for output or null and the console follows its tail.",
      },
    },
  },
  render: (args) => (
    <DemoCard
      title="Phase header and streamed log"
      code="LaunchConsole"
      stack
      caption="The status line shows the current launch phase with a spinner until ready; the log streams lines and scrolls to the newest output. Change phase or lines in Controls."
    >
      <LaunchConsole {...args} />
    </DemoCard>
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
      <div className="demo-grid">
        <DemoCard
          title="Success toast"
          code="Toast"
          caption="Inline success notice with role=status and a Dismiss notification close button."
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
          caption="Bounded preview of the error toast (role=alert) rendered through ToastHost. In the real app the shared ToastHost is fixed to the window’s bottom-right."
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
      <p className="demo-caption">
        Notifications remain visible until the user dismisses them or a newer notice replaces them;
        dismissal plays the shared exit transition and persists in this story until you restore it.
        Every close button is labeled Dismiss notification.
      </p>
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
          "Success Toast rendered inline and an error toast rendered through ToastHost inside a bounded preview stage; in the app ToastHost is fixed to the window’s bottom-right. Notifications stay until dismissed or replaced; each close button is labeled Dismiss notification and the story offers Show notifications again after dismissal.",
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

export const DetailPane: StoryObj = {
  parameters: {
    docs: {
      description: {
        story:
          "Full-window Pane pattern shown in a framed stage: pinned header with back link, title, and Edit action above scrollable label/value details. The heading receives focus when the pane mounts.",
      },
    },
  },
  render: () => (
    <DemoCard
      title="Detail pane"
      code="Pane"
      stack
      caption="Header: back link (Templates), title (Web app), and trailing Edit action. Body: scrollable label/value details below the pinned pane header."
    >
      <div className="pane-demo">
        <Pane
          label="Web app"
          backLabel="Templates"
          onBack={() => {}}
          actions={<button type="button" className="btn">Edit</button>}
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
  ),
};

export const Splash: StoryObj = {
  parameters: {
    docs: {
      description: {
        story:
          "Bounded 300×300 preview of the boot splash inside a labeled demo card. The animated sunrise is decorative while the status text announces startup; reduced-motion settings stop the animation. The real app shows the splash full-window during startup.",
      },
    },
  },
  render: () => (
    <DemoCard
      title="Boot splash"
      code="BootSplash"
      stack
      caption="Animated sunrise and status text shown in a bounded 300×300 preview. The sunrise is decorative while the status text announces startup; reduced-motion settings stop the animation. The real app shows BootSplash full-window during startup."
    >
      <div className="splash-preview">
        <BootSplash />
      </div>
    </DemoCard>
  ),
};
