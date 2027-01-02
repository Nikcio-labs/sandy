import { useState } from "react";
import type { CSSProperties, ReactNode } from "react";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, within } from "storybook/test";
import usage from "virtual:sandy-usage";
import theme from "../../styles/theme.css?raw";
import Icon, { iconNames } from "../../common/components/Icon";
import { PageHead } from "../../common/components/PageHead";
import { UsageDisclosure, UsageFilterBar } from "./UsageDisclosure";
import type { UsageFilter } from "./UsageDisclosure";
import "./foundations.css";

export default {
  title: "Foundations",
  tags: ["autodocs"],
  parameters: {
    docs: {
      subtitle: "Design tokens, typography, and icons",
      description: {
        component:
          "Sandy’s visual language: color tokens from `src/styles/theme.css` as swatches, non-color tokens grouped with live specimens, the app’s typography styles in context, and every icon in the shared registry.",
      },
    },
  },
} satisfies Meta;

type Token = { name: string; value: string; resolved: string };

function resolveVariables(value: string, styles: CSSStyleDeclaration) {
  let resolved = value.trim();
  for (let pass = 0; pass < 5 && resolved.includes("var("); pass++) {
    const replaced = resolved.replace(
      /var\(\s*(--[\w-]+)\s*(?:,\s*((?:[^()]|\([^()]*\))*))?\)/g,
      (match: string, name: string, fallback?: string) => {
        const replacement = styles.getPropertyValue(name).trim();
        if (replacement) return replacement;
        const trimmedFallback = fallback?.trim();
        return trimmedFallback || match;
      },
    );
    if (replaced === resolved) break;
    resolved = replaced;
  }
  return resolved.trim();
}

function readTokens(): Token[] {
  const styles = getComputedStyle(document.documentElement);
  const names = new Set([...theme.matchAll(/(--[\w-]+)\s*:/g)].map((match) => match[1]));
  return [...names].map((name) => {
    const value = styles.getPropertyValue(name).trim();
    return { name, value, resolved: resolveVariables(value, styles) };
  });
}

function isColorToken(token: Token) {
  return CSS.supports("color", token.resolved);
}

const COLOR_GROUPS: Array<{ label: string; names: string[] }> = [
  {
    label: "Neutrals & surfaces",
    names: [
      "--paper",
      "--surface",
      "--surface-soft",
      "--surface-sunken",
      "--rail",
      "--line",
      "--line-strong",
      "--ink",
      "--muted",
      "--faint",
      "--field-border",
      "--field-disabled",
      "--backdrop",
    ],
  },
  {
    label: "Brand & accents",
    names: [
      "--brand",
      "--brand-dark",
      "--brand-soft",
      "--brand-border",
      "--brand-faint",
      "--sky",
      "--sun",
      "--ridge",
      "--dune",
      "--dune-shade",
    ],
  },
  {
    label: "Status & feedback",
    names: [
      "--green",
      "--green-soft",
      "--blue",
      "--blue-soft",
      "--sand",
      "--sand-soft",
      "--sand-border",
      "--red",
      "--red-soft",
      "--red-border",
      "--violet",
      "--violet-soft",
      "--teal",
      "--teal-soft",
      "--rose",
      "--rose-soft",
    ],
  },
];

const OTHER_COLORS = "Other colors";

function groupColors(tokens: Token[]) {
  const known = new Map<string, string>();
  for (const group of COLOR_GROUPS) {
    for (const name of group.names) known.set(name, group.label);
  }
  const labels = [...COLOR_GROUPS.map((group) => group.label), OTHER_COLORS];
  const grouped = new Map(labels.map((label) => [label, [] as Token[]]));
  for (const token of tokens) {
    const label = known.get(token.name) ?? OTHER_COLORS;
    grouped.get(label)?.push(token);
  }
  return labels
    .map((label) => ({ label, tokens: grouped.get(label) ?? [] }))
    .filter((group) => group.tokens.length > 0);
}

type TokenCategory = "typography" | "spacing" | "radii" | "shadows" | "motion" | "focus" | "other";

const TOKEN_CATEGORIES: Array<{ id: TokenCategory; label: string; description: string }> = [
  {
    id: "typography",
    label: "Typography",
    description: "Font families and the size tokens shared typography builds on.",
  },
  {
    id: "spacing",
    label: "Spacing",
    description: "Layout rhythm steps; each bar spans the token’s resolved width.",
  },
  {
    id: "radii",
    label: "Radii",
    description: "Corner rounding from compact controls to desktop windows.",
  },
  {
    id: "shadows",
    label: "Shadows",
    description: "Elevation layers for panels, floating surfaces, and dialogs.",
  },
  {
    id: "motion",
    label: "Motion",
    description: "Durations and easing curves; hover a track to preview the transition, or use reduced motion to keep it still.",
  },
  {
    id: "focus",
    label: "Focus",
    description: "The keyboard focus ring and its offset against bordered controls.",
  },
  {
    id: "other",
    label: "Other tokens",
    description: "Non-color tokens without a dedicated specimen yet.",
  },
];

function categorizeToken(name: string): TokenCategory {
  if (["--display", "--body", "--mono"].includes(name) || name.startsWith("--type-")) {
    return "typography";
  }
  if (name.startsWith("--space")) return "spacing";
  if (name.startsWith("--radius")) return "radii";
  if (name.startsWith("--shadow")) return "shadows";
  if (
    ["--out", "--enter", "--hover", "--press", "--panel"].includes(name) ||
    name.startsWith("--motion-") ||
    name.startsWith("--duration") ||
    name.startsWith("--ease") ||
    name.startsWith("--transition")
  ) {
    return "motion";
  }
  if (name.startsWith("--focus")) return "focus";
  return "other";
}

function groupTokens(tokens: Token[]) {
  const grouped = new Map<TokenCategory, Token[]>(
    TOKEN_CATEGORIES.map((category) => [category.id, [] as Token[]]),
  );
  for (const token of tokens) grouped.get(categorizeToken(token.name))?.push(token);
  return TOKEN_CATEGORIES.map((category) => ({
    ...category,
    tokens: grouped.get(category.id) ?? [],
  })).filter((category) => category.tokens.length > 0);
}

const TYPE_SIZE_SAMPLES: Record<string, { text: string; fontFamily: string; fontWeight: number }> = {
  "--type-title": { text: "Your sandboxes", fontFamily: "var(--display)", fontWeight: 620 },
  "--type-heading": { text: "Bring your project", fontFamily: "var(--display)", fontWeight: 600 },
  "--type-label": { text: "Create sandbox", fontFamily: "var(--body)", fontWeight: 600 },
  "--type-meta": { text: "Workspace path", fontFamily: "var(--body)", fontWeight: 400 },
};

function isEasingValue(value: string) {
  return /cubic-bezier|ease|linear|steps/.test(value);
}

function renderTokenSpecimen(category: TokenCategory, token: Token): ReactNode {
  const { name, value, resolved } = token;
  switch (category) {
    case "typography": {
      if (name === "--display" || name === "--body" || name === "--mono") {
        const sample =
          name === "--mono"
            ? "const sandbox = \"web\";"
            : name === "--body"
              ? "Save an environment and reuse it."
              : "Your sandboxes";
        return (
          <span className="foundations-font-sample" style={{ fontFamily: `var(${name})` }}>
            {sample}
          </span>
        );
      }
      const sample = TYPE_SIZE_SAMPLES[name] ?? {
        text: "Aa",
        fontFamily: "var(--body)",
        fontWeight: 400,
      };
      return (
        <span
          className="foundations-size-sample"
          style={{
            fontSize: `var(${name})`,
            fontFamily: sample.fontFamily,
            fontWeight: sample.fontWeight,
          }}
        >
          {sample.text}
        </span>
      );
    }
    case "spacing":
      return (
        <span className="foundations-spacing-sample">
          <span className="foundations-spacing-track">
            <span className="foundations-spacing-bar" style={{ width: `var(${name})` }} />
          </span>
          <span className="foundations-spacing-value">{value}</span>
        </span>
      );
    case "radii":
      return <span className="foundations-radius-box" style={{ borderRadius: `var(${name})` }} />;
    case "shadows":
      return (
        <span className="foundations-shadow-field">
          <span className="foundations-shadow-box" style={{ boxShadow: `var(${name})` }} />
        </span>
      );
    case "motion": {
      const style: CSSProperties = isEasingValue(resolved)
        ? { transitionTimingFunction: `var(${name})`, transitionDuration: "450ms" }
        : { transitionDuration: `var(${name})` };
      return (
        <span className="foundations-motion-track">
          <span className="foundations-motion-thumb" style={style} />
        </span>
      );
    }
    case "focus":
      if (name === "--focus-ring") {
        return (
          <span
            className="foundations-focus-sample"
            style={{ outline: `var(${name})`, outlineOffset: "var(--focus-ring-offset)" }}
          >
            Focus ring
          </span>
        );
      }
      if (name === "--focus-ring-offset") {
        return (
          <span
            className="foundations-focus-sample"
            style={{ outline: "var(--focus-ring)", outlineOffset: `var(${name})` }}
          >
            Focus ring
          </span>
        );
      }
      return <span className="foundations-generic-sample">{value}</span>;
    case "other":
      return <span className="foundations-generic-sample">{value}</span>;
  }
}

function tokenUsage(name: string) {
  return usage.tokens[name] ?? { files: [], aliases: [] };
}

function matchesTokenFilter(name: string, filter: UsageFilter): boolean {
  const entry = tokenUsage(name);
  if (filter === "unused") return entry.files.length === 0 && entry.aliases.length === 0;
  if (filter === "single") return entry.files.length === 1;
  return true;
}

function matchesIconFilter(name: string, filter: UsageFilter): boolean {
  const count = usage.icons[name]?.length ?? 0;
  if (filter === "unused") return count === 0;
  if (filter === "single") return count === 1;
  return true;
}

function PaletteView() {
  const [filter, setFilter] = useState<UsageFilter>("all");
  const colors = readTokens().filter(isColorToken);
  const unusedCount = colors.filter((token) => matchesTokenFilter(token.name, "unused")).length;
  const singleCount = colors.filter((token) => matchesTokenFilter(token.name, "single")).length;
  const visibleColors = colors.filter((token) => matchesTokenFilter(token.name, filter));
  const groups = groupColors(visibleColors);
  return (
    <section className="foundations">
      <p className="foundations-caption">
        Color tokens read from <code>src/styles/theme.css</code> and resolved on{" "}
        <code>:root</code>. New tokens appear automatically in their group or under{" "}
        <strong>Other colors</strong>. Each card shows references outside tests and stories.
      </p>
      <UsageFilterBar
        filter={filter}
        onChange={setFilter}
        total={colors.length}
        unused={unusedCount}
        single={singleCount}
      />
      {groups.length === 0 ? (
        <p className="usage-empty-filter">No color tokens match this usage filter.</p>
      ) : (
        groups.map((group) => (
          <div className="foundations-group" key={group.label}>
            <div className="foundations-group-head">
              <h2 className="foundations-group-title">{group.label}</h2>
              <span className="badge">{group.tokens.length} tokens</span>
            </div>
            <div className="foundations-grid">
              {group.tokens.map((token) => {
                const info = tokenUsage(token.name);
                return (
                  <div className="foundations-token-card" key={token.name}>
                    <div className="foundations-swatch-frame">
                      <div className="foundations-swatch" style={{ backgroundColor: token.value }} />
                    </div>
                    <div className="foundations-token-meta">
                      <code className="foundations-token-name">{token.name}</code>
                      <code className="foundations-token-value">{token.resolved}</code>
                    </div>
                    <UsageDisclosure kind="token" files={info.files} aliases={info.aliases} />
                  </div>
                );
              })}
            </div>
          </div>
        ))
      )}
    </section>
  );
}

function DesignTokensView() {
  const [filter, setFilter] = useState<UsageFilter>("all");
  const tokens = readTokens().filter((token) => !isColorToken(token));
  const unusedCount = tokens.filter((token) => matchesTokenFilter(token.name, "unused")).length;
  const singleCount = tokens.filter((token) => matchesTokenFilter(token.name, "single")).length;
  const visibleTokens = tokens.filter((token) => matchesTokenFilter(token.name, filter));
  const groups = groupTokens(visibleTokens);
  return (
    <section className="foundations">
      <p className="foundations-caption">
        Non-color tokens read from <code>src/styles/theme.css</code>. Each card shows the token
        name, resolved value, a specimen for its category, and references outside tests and
        stories; new tokens appear automatically.
      </p>
      <UsageFilterBar
        filter={filter}
        onChange={setFilter}
        total={tokens.length}
        unused={unusedCount}
        single={singleCount}
      />
      {groups.length === 0 ? (
        <p className="usage-empty-filter">No design tokens match this usage filter.</p>
      ) : (
        groups.map((group) => (
          <div className="foundations-group" key={group.id}>
            <div className="foundations-group-head">
              <div className="foundations-group-heading">
                <h2 className="foundations-group-title">{group.label}</h2>
                <p className="foundations-group-description">{group.description}</p>
              </div>
              <span className="badge">{group.tokens.length} tokens</span>
            </div>
            <div className="foundations-grid">
              {group.tokens.map((token) => {
                const info = tokenUsage(token.name);
                return (
                  <div
                    className={`foundations-token-card${
                      group.id === "motion" ? " foundations-motion-card" : ""
                    }`}
                    key={token.name}
                  >
                    <div className="foundations-specimen">
                      {renderTokenSpecimen(group.id, token)}
                    </div>
                    <div className="foundations-token-meta">
                      <code className="foundations-token-name">{token.name}</code>
                      <code className="foundations-token-value">{token.resolved}</code>
                    </div>
                    <UsageDisclosure kind="token" files={info.files} aliases={info.aliases} />
                  </div>
                );
              })}
            </div>
          </div>
        ))
      )}
    </section>
  );
}

function TypographyView() {
  const specimens: Array<{
    name: string;
    selector: string;
    details: string;
    sample: ReactNode;
  }> = [
    {
      name: "Page title",
      selector: ".pagehead h1",
      details:
        "--type-title · --display · 620 weight · -0.035em tracking · 1.16 line-height (25px below 720px)",
      sample: (
        <div className="foundations-type-pagehead">
          <PageHead title="Your sandboxes" />
        </div>
      ),
    },
    {
      name: "Section heading",
      selector: "h2",
      details: "--type-heading 24px · --display · 600 weight · -0.6px tracking",
      sample: <h2>Bring your project</h2>,
    },
    {
      name: "Subheading",
      selector: "h3",
      details: "19px · --display · 600 weight · -0.3px tracking",
      sample: <h3>Choose an agent or workload</h3>,
    },
    {
      name: "Body copy",
      selector: "body / p",
      details: "--body 16px / 1.5 · normal weight · --ink",
      sample: (
        <p>Save an environment with an agent and compatible mixins, then reuse it here.</p>
      ),
    },
    {
      name: "Action label",
      selector: ".btn",
      details: "--type-label 15px · --body · 600 weight",
      sample: (
        <button type="button" className="btn primary">
          Create sandbox
        </button>
      ),
    },
    {
      name: "Help text",
      selector: ".help",
      details: "14px / 1.65 · 400 weight · --muted",
      sample: <p className="help">Choose a project folder or start without one.</p>,
    },
    {
      name: "Meta label",
      selector: ".eyebrow",
      details: "--type-meta 13px · 600 weight · --brand-dark",
      sample: <span className="eyebrow">Workspace path</span>,
    },
    {
      name: "Inline code",
      selector: "code",
      details: "--mono 14px · inherits text color and line-height",
      sample: (
        <p>
          Project folder: <code>/home/user/projects/web</code>
        </p>
      ),
    },
    {
      name: "Code block",
      selector: "pre",
      details: "--mono 14px / 1.75 · --surface-sunken · --radius-lg",
      sample: <pre>{"name: web\nagent: claude\nworkspace: /home/user/projects/web"}</pre>,
    },
    {
      name: "Link",
      selector: "a",
      details: "--brand-dark · underline offset 3px",
      sample: (
        <p>
          Read the{" "}
          <a href="https://docs.docker.com/ai/sandboxes/" target="_blank" rel="noreferrer">
            Docker Sandboxes documentation
          </a>{" "}
          before creating a template.
        </p>
      ),
    },
  ];

  return (
    <section className="foundations">
      <p className="foundations-caption">
        Sandy’s typography in context, using element defaults from <code>src/styles/base.css</code>{" "}
        and shared class styles from <code>src/styles/</code> alongside the tokens in{" "}
        <code>src/styles/theme.css</code>.
      </p>
      <div className="foundations-type-list">
        {specimens.map((specimen) => (
          <div className="foundations-type-row" key={specimen.name}>
            <div className="foundations-type-meta">
              <strong>{specimen.name}</strong>
              <code>{specimen.selector}</code>
              <span>{specimen.details}</span>
            </div>
            <div className="foundations-type-sample">{specimen.sample}</div>
          </div>
        ))}
      </div>
    </section>
  );
}

function IconsView() {
  const [filter, setFilter] = useState<UsageFilter>("all");
  const unusedCount = iconNames.filter((name) => matchesIconFilter(name, "unused")).length;
  const singleCount = iconNames.filter((name) => matchesIconFilter(name, "single")).length;
  const visibleIcons = iconNames.filter((name) => matchesIconFilter(name, filter));
  return (
    <section className="foundations">
      <p className="foundations-caption">
        {iconNames.length} icons from the shared registry in{" "}
        <code>src/common/components/Icon.tsx</code>, rendered at the default 22px size with each
        icon’s configured stroke weight and app references outside tests and stories.
      </p>
      <UsageFilterBar
        filter={filter}
        onChange={setFilter}
        total={iconNames.length}
        unused={unusedCount}
        single={singleCount}
      />
      {visibleIcons.length === 0 ? (
        <p className="usage-empty-filter">No icons match this usage filter.</p>
      ) : (
        <div className="foundations-icon-grid">
          {visibleIcons.map((name) => (
            <div className="foundations-icon-tile" key={name}>
              <span className="foundations-icon-glyph">
                <Icon name={name} />
              </span>
              <code>{name}</code>
              <UsageDisclosure kind="icon" files={usage.icons[name] ?? []} />
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

export const Palette = {
  parameters: {
    docs: {
      description: {
        story:
          "Every color token from `src/styles/theme.css` grouped into neutrals and surfaces, brand and accent colors, status and feedback colors, with a fallback group for new tokens, app-usage disclosures, and usage filters.",
      },
    },
  },
  render: () => <PaletteView />,
};

export const DesignTokens = {
  parameters: {
    docs: {
      description: {
        story:
          "Every non-color token from `src/styles/theme.css`, grouped into typography, spacing, radii, shadows, motion, focus, and other tokens, with a live specimen, resolved value, app-usage disclosure, and usage filters.",
      },
    },
  },
  render: () => <DesignTokensView />,
};

export const Typography = {
  parameters: {
    docs: {
      description: {
        story:
          "Labeled specimens for Sandy’s real typography styles: each row names the style, its selector or token, and renders sample copy with the app’s shared styles.",
      },
    },
  },
  render: () => <TypographyView />,
};

export const Icons: StoryObj = {
  parameters: {
    docs: {
      description: {
        story:
          "Every icon in the shared registry, shown on a consistent tile with its code name, app-usage disclosure, and usage filters so reviewers can compare marks and spot unused icons.",
      },
    },
  },
  render: () => <IconsView />,
  play: async ({ canvas, userEvent }) => {
    const filterGroup = canvas.getByRole("group", { name: "Filter by app usage" });
    const allButton = within(filterGroup).getByRole("button", { name: /^All\b/ });
    const unusedButton = within(filterGroup).getByRole("button", { name: /^Unused\b/ });
    await expect(allButton).toHaveAttribute("aria-pressed", "true");
    await userEvent.click(unusedButton);
    await expect(unusedButton).toHaveAttribute("aria-pressed", "true");
    await userEvent.click(allButton);
    await expect(allButton).toHaveAttribute("aria-pressed", "true");
  },
};
