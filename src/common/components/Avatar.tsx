import { cva } from "class-variance-authority";
import { cn } from "../lib/cn";
import Icon, { type IconName } from "./Icon";

const palettes = ["", "blue", "sand", "green", "red", "violet", "teal", "rose"] as const;

const avatarVariants = cva("avatar grid size-10 shrink-0 place-items-center rounded-lg", {
  variants: {
    palette: {
      "": "bg-brand-soft text-brand-dark",
      blue: "blue bg-blue-soft text-blue",
      sand: "sand bg-sand-soft text-sand",
      green: "green bg-green-soft text-green",
      red: "red bg-red-soft text-red",
      violet: "violet bg-violet-soft text-violet",
      teal: "teal bg-teal-soft text-teal",
      rose: "rose bg-rose-soft text-rose",
    },
  },
  defaultVariants: {
    palette: "",
  },
});

const glyphs: readonly IconName[] = [
  "code",
  "terminal",
  "folder",
  "box",
  "dune",
  "cactus",
  "sun",
  "moon",
  "palm",
  "tent",
  "compass",
  "wave",
  "shell",
  "campfire",
  "mountain",
  "map",
  "flag",
  "bolt",
  "leaf",
  "cloud",
  "star",
  "anchor",
  "sailboat",
  "telescope",
  "hourglass",
];

export type AvatarPalette = (typeof palettes)[number];

/** The stable glyph and tint a name maps to. Exposed so stories and tests can reason about the rotation without rendering it. */
export function avatarStyle(name: string): { glyph: IconName; palette: AvatarPalette } {
  let hash = 0;
  for (const character of name) {
    hash = (hash * 31 + character.charCodeAt(0)) % 997;
  }
  return {
    glyph: glyphs[hash % glyphs.length],
    palette: palettes[Math.floor(hash / glyphs.length) % palettes.length],
  };
}

/** A stable per-name tint and glyph, so one sandbox keeps its tile everywhere it appears (list, inspector). Nothing is stored; renaming changes the tile. */
export function Avatar({ name, className }: { name: string; className?: string }) {
  const { glyph, palette } = avatarStyle(name);
  return (
    <span
      data-slot="avatar"
      aria-hidden="true"
      className={cn(avatarVariants({ palette }), className)}
    >
      <Icon name={glyph} size={18} />
    </span>
  );
}
