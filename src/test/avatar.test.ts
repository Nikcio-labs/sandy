import { describe, expect, it } from "vite-plus/test";
import { avatarStyle } from "../common/components/Avatar";

describe("sandbox avatars", () => {
  it("derives the same tile from the same name", () => {
    expect(avatarStyle("web")).toEqual(avatarStyle("web"));
    expect(avatarStyle("")).toEqual({ glyph: "code", palette: "" });
    expect(avatarStyle("web")).not.toEqual(avatarStyle("api"));
  });

  it("spreads names across every glyph and tint", () => {
    const glyphs = new Set<string>();
    const palettes = new Set<string>();
    for (let index = 0; index < 200; index++) {
      const { glyph, palette } = avatarStyle(`sandbox-${index}`);
      glyphs.add(glyph);
      palettes.add(palette);
    }
    expect(glyphs.size).toBe(25);
    expect(palettes.size).toBe(8);
  });
});
