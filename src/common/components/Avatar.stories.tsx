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
      <div className="grid gap-4">
        <div className="flex min-w-0 flex-wrap items-center gap-3.5 [&_.avatar_.icon]:size-[22px] [&_.avatar]:size-12 [&_.avatar]:rounded-[12px]">
          <Tile name={name} />
          <div className="grid min-w-0 gap-0.5 [&_code]:text-[12px] [&_code]:text-muted [&_code]:[overflow-wrap:anywhere] [&_strong]:text-[15px] [&_strong]:[overflow-wrap:anywhere]">
            <strong>{name || "Empty name"}</strong>
            <code>
              {glyph} · {palette || "brand"}
            </code>
          </div>
        </div>
        {showGrid && (
          <div className="grid grid-cols-[repeat(auto-fill,minmax(min(150px,100%),1fr))] gap-2">
            {samples.map((sample) => (
              <div
                className="flex min-w-0 items-center gap-sm rounded-lg border border-line bg-surface px-2.5 py-2 [&_code]:text-[12px] [&_code]:text-muted [&_code]:[overflow-wrap:anywhere]"
                key={sample}
              >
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
