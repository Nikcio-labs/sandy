import { useState } from "react";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { Avatar } from "../../common/components/Avatar";
import BootSplash from "../../common/components/BootSplash";
import { Combobox } from "../../common/components/Combobox";
import { Dunes } from "../../common/components/Dunes";
import { ErrorBanner } from "../../common/components/ErrorBanner";
import Icon from "../../common/components/Icon";
import InfoTip from "../../common/components/InfoTip";
import { LaunchConsole } from "../../common/components/LaunchConsole";
import { PageHead } from "../../common/components/PageHead";
import { Pane } from "../../common/components/Pane";
import { SearchField } from "../../common/components/SearchField";
import { StatePill } from "../../common/components/StatePill";
import { Toast, ToastHost } from "../../common/components/Toast";
import "./gallery.css";

export default {
  title: "Components",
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
export const Fields = () => (
  <>
    <div className="fields">
      <label className="field">
        Template
        <input placeholder="Template name" />
      </label>
      <label className="field">
        Release
        <select>
          <option>v4.0.0</option>
        </select>
      </label>
    </div>
    <label className="check">
      <input type="checkbox" defaultChecked />
      Clone mode
    </label>
  </>
);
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
  render: ScopeCombobox,
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("combobox"));
  },
};
export const InformationTip: StoryObj = {
  render: () => (
    <div className="actions">
      Recommended <InfoTip label="Shell lets you choose the tools for your environment." />
    </div>
  ),
  play: ({ canvas }) => {
    canvas.getByRole("img").focus();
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
