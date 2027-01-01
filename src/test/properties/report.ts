import type { Invariant } from "./always.ts";
import { invariants } from "./invariants.ts";
import type { PropertyCheckNode, PropertyCheckResult, PropertyReport } from "./protocol.ts";

const MAX_PASS_NODES = 20;
const CHROME_EXCLUSION = ".sb-wrapper, #storybook-docs, #storybook-highlights-root";

function snippet(element: Element): string {
  const raw = element.outerHTML;
  return raw.length > 200 ? `${raw.slice(0, 200)}…` : raw;
}

function cssSelector(element: Element): string {
  if (element.id) return `#${CSS.escape(element.id)}`;
  const parts: string[] = [];
  let current: Element | null = element;
  while (current && current !== document.body && parts.length < 5) {
    if (current.id) {
      parts.unshift(`#${CSS.escape(current.id)}`);
      break;
    }
    const tag = current.tagName.toLowerCase();
    const parent: HTMLElement | null = current.parentElement;
    if (!parent) {
      parts.unshift(tag);
      break;
    }
    const sameTag = [...parent.children].filter((child) => child.tagName === current?.tagName);
    if (sameTag.length === 1) {
      parts.unshift(tag);
    } else {
      const index = sameTag.indexOf(current) + 1;
      parts.unshift(`${tag}:nth-of-type(${index})`);
    }
    current = parent;
  }
  return parts.join(" > ");
}

function matchedElements(selector: string | undefined): Element[] {
  if (!selector) return [];
  return [...document.querySelectorAll(selector)].filter(
    (element) => !element.closest(CHROME_EXCLUSION),
  );
}

function collectPassNodes(invariant: Invariant, checked: number): PropertyCheckNode[] {
  if (checked === 0 || !invariant.selector) return [];
  return matchedElements(invariant.selector)
    .slice(0, MAX_PASS_NODES)
    .map((element) => ({
      message: "Element satisfies this property.",
      html: snippet(element),
      selector: cssSelector(element),
    }));
}

function enrichViolationNodes(
  invariant: Invariant,
  findings: { message: string; html?: string; selector?: string }[],
): PropertyCheckNode[] {
  const candidates = invariant.selector ? matchedElements(invariant.selector) : [];
  return findings.map((finding) => {
    if (finding.selector) return finding;
    if (finding.html && candidates.length) {
      const prefix = finding.html.replace(/…$/, "");
      const match = candidates.find((element) => element.outerHTML.startsWith(prefix));
      if (match) return { ...finding, selector: cssSelector(match) };
    }
    return { ...finding, selector: invariant.selector };
  });
}

export function invariantMatchesStory(invariant: Invariant, storyId: string): boolean {
  if (invariant.components.length === 0) return true;
  if (storyId.startsWith("components-")) {
    return invariant.components.includes(storyId.slice("components-".length));
  }
  return false;
}

/** Runs every UI invariant against the live story DOM and filters passes to the active story. */
export function runStoryInvariants(storyId: string): PropertyReport {
  const violations: PropertyCheckResult[] = [];
  const passes: PropertyCheckResult[] = [];
  const isComponentStory = storyId.startsWith("components-");

  for (const invariant of invariants) {
    const scope = invariant.components.length === 0 ? "global" : "component";
    const owned = invariantMatchesStory(invariant, storyId);
    const outcome = invariant.check();

    if (outcome.violations.length > 0) {
      violations.push({
        id: invariant.id,
        title: invariant.title,
        rule: invariant.rule,
        scope,
        checked: outcome.checked,
        nodes: enrichViolationNodes(invariant, outcome.violations),
      });
      continue;
    }

    // Component stories display their own rules plus global rules; window stories display every rule that matched elements on screen plus global rules.
    const includePass = isComponentStory
      ? owned
      : scope === "global" || outcome.checked > 0;
    if (includePass) {
      passes.push({
        id: invariant.id,
        title: invariant.title,
        rule: invariant.rule,
        scope,
        checked: outcome.checked,
        nodes: collectPassNodes(invariant, outcome.checked),
      });
    }
  }

  return { storyId, violations, passes };
}
