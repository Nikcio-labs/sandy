import type { Meta } from "@storybook/react-vite";
import { Avatar as Tile, avatarStyle } from "../../../common/components/Avatar";
import { Dunes } from "../../../common/components/Dunes";
import { StatePill as Pill } from "../../../common/components/StatePill";
import { storyRules } from "../behavior";
import { frame, select, specimen } from "./specimen";

export default {
  title: "Components/Identity",
  tags: ["autodocs"],
  decorators: [frame],
} satisfies Meta;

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
  "web-25",
];
export const Avatar = specimen(
  { name: "web", showGrid: true },
  storyRules.avatars,
  ({ name, showGrid }) => {
    const { glyph, palette } = avatarStyle(name);
    return (
      <div className="demo-stack">
        <div className="avatar-featured">
          <Tile name={name} />
          <div className="avatar-meta">
            <strong>{name || "Empty name"}</strong>
            <code>
              {glyph} · {palette || "brand"}
            </code>
          </div>
        </div>
        {showGrid && (
          <div className="avatar-specimen-grid">
            {samples.map((sample) => (
              <div className="avatar-specimen" key={sample}>
                <Tile name={sample} />
                <code>{sample}</code>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  },
);

export const Badge = specimen(
  { label: "Recommended", variant: "green" },
  [
    "Badges label metadata rather than actions. Use neutral for counts, accent for type, green for success, danger for required or invalid values and pill for versions.",
  ],
  ({ label, variant }) => (
    <span className={variant === "neutral" ? "badge" : `badge ${variant}`}>{label}</span>
  ),
  { variant: select("neutral", "accent", "green", "danger", "pill") },
);

export const StatePill = specimen(
  { state: "running" },
  storyRules.statePills,
  ({ state }) => <Pill state={state} />,
  { state: select("running", "stopped", "starting", "stopping", "error", "") },
);

export const Sunrise = specimen({ awake: true }, storyRules.sandboxSunrise, ({ awake }, update) => (
  <div className="sunrise-sample">
    <div className="sunrise-preview">
      <Dunes awake={awake} />
    </div>
    <div className="actions sunrise-actions">
      <Pill state={awake ? "running" : "stopped"} />
      <button type="button" className="btn small" onClick={() => update({ awake: !awake })}>
        {awake ? "Stop" : "Start"}
      </button>
    </div>
  </div>
));
