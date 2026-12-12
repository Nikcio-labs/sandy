/**
 * Unicode format controls (bidi overrides and isolates, zero-width marks and
 * joiners, and similar invisible characters) can reorder or hide the text
 * around them: a kit named "\u202EedoC edualC" displays as "Claude Code".
 *
 * Identity and keys keep the raw string. Every untrusted string that is shown
 * to the user goes through this helper, so a control becomes a visible
 * "[U+202E]" escape instead of being applied by the renderer.
 */
const FORMAT_CONTROL = /\p{Cf}/gu;

export function displayText(value: string): string {
  return value.replace(FORMAT_CONTROL, (character) => {
    const code = character.codePointAt(0) ?? 0;
    return `[U+${code.toString(16).toUpperCase().padStart(4, "0")}]`;
  });
}
