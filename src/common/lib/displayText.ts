/**
 * Bidi formatting controls can reorder or hide the text around them: a kit
 * named "\u202EedoC edualC" displays as "Claude Code". Identity and keys keep
 * the raw string. Display sites for untrusted names, provider metadata, and
 * CLI/update text pass the value through this helper, so one of these controls
 * becomes a visible "[U+202E]" escape instead of being applied by the renderer.
 *
 * The set is limited to controls that change the visual order of a run:
 * U+061C, U+200E/F, U+202A–E, and U+2066–F. Zero-width joiners (U+200D) and
 * other invisible characters that do not reorder text are preserved so
 * legitimate emoji sequences keep rendering.
 */
const BIDI_CONTROL = /[\u061C\u200E\u200F\u202A-\u202E\u2066-\u206F]/g;

export function displayText(value: string): string {
  return value.replace(BIDI_CONTROL, (character) => {
    const code = character.codePointAt(0) ?? 0;
    return `[U+${code.toString(16).toUpperCase().padStart(4, "0")}]`;
  });
}
