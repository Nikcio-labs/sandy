// Checks run in the page, both directly after a story and via Playwright after each generated action. Their bodies must not close over Node or module state.
export function always(rule: string, components: string[], check: () => void) {
  return { rule, components, check };
}
