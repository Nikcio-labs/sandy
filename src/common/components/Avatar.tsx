import Icon from "./Icon";
import type { IconName } from "./Icon";

/** Each tint pairs a hue with its soft background in `avatar.css`; the empty
 *  name selects the default brand tint. */
const palettes = ["", "blue", "sand", "green", "red", "violet", "teal", "rose"] as const;

/** A broad decorative set, so unrelated sandbox names rarely draw the same
 *  glyph. Adding a glyph is safe; removing or reordering one changes which
 *  tile an existing sandbox shows. */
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

/** The stable glyph and tint a name maps to. Exposed so stories and tests can
 *  reason about the rotation without rendering it. */
export function avatarStyle(name: string): { glyph: IconName; palette: AvatarPalette } {
  let hash = 0;
  for (const character of name) {
    hash = (hash * 31 + character.charCodeAt(0)) % 997;
  }
  return {
    glyph: glyphs[hash % glyphs.length],
    // Divide by the glyph count so the tint reads higher hash digits: using the
    // same low digits for both would tie every tint to a small group of glyphs.
    palette: palettes[Math.floor(hash / glyphs.length) % palettes.length],
  };
}

/** A stable per-name tint and glyph, so one sandbox keeps its tile everywhere
 *  it appears (list, inspector). Nothing is stored; renaming changes the tile. */
export function Avatar({ name }: { name: string }) {
  const { glyph, palette } = avatarStyle(name);
  return (
    <span className={`avatar ${palette}`.trimEnd()}>
      <Icon name={glyph} size={18} />
    </span>
  );
}
