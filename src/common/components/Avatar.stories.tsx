import type { Meta } from "@storybook/react-vite";
import { Avatar as Tile, avatarStyle } from "./Avatar";
import { frame, specimen } from "../../test/stories/specimen";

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
  [
    "A name hashes deterministically with (hash * 31 + charCode) % 997, so the same name maps to the same tile across surfaces such as lists and the inspector.",
    "The hash selects from 25 glyphs and 8 tints (default brand plus blue, sand, green, red, violet, teal, and rose).",
    "hash % 25 selects the glyph while floor(hash / 25) % 8 selects the tint, so the two are not tied to the same digits.",
    "Nothing is stored: renaming a sandbox immediately changes its tile everywhere.",
  ],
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
  undefined,
  {
    api: { name: "api", showGrid: false },
    docs: { name: "docs", showGrid: false },
    build: { name: "build", showGrid: false },
    Empty: { name: "", showGrid: false },
  },
);
