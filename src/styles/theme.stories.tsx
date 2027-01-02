import type { CSSProperties, ReactNode } from "react";
import type { Meta } from "@storybook/react-vite";
import theme from "./theme.css?raw";
import { PageHead } from "../common/components/PageHead";
import { Badge } from "../common/components/Badge";
import { Button } from "../common/components/Button";
import { cn } from "../common/lib/cn";

export default {
  title: "Foundations",
  tags: ["autodocs"],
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
      "--backdrop-soft",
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
      "--selection-bg",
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
    description:
      "Durations and easing curves; hover a track to preview the transition, or use reduced motion to keep it still.",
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
  if (
    ["--display", "--body", "--mono"].includes(name) ||
    name.startsWith("--type-") ||
    name.startsWith("--leading-") ||
    name.startsWith("--tracking-")
  ) {
    return "typography";
  }
  if (name.startsWith("--space") || name === "--rail-width" || name.startsWith("--breakpoint-")) {
    return "spacing";
  }
  if (name.startsWith("--radius")) return "radii";
  if (name.startsWith("--shadow")) return "shadows";
  if (
    ["--out", "--in-out", "--drawer", "--hover", "--press", "--menu", "--tooltip", "--panel", "--dialog", "--toast"].includes(name) ||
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

const TYPE_SIZE_SAMPLES: Record<string, { text: string; fontFamily: string; fontWeight: number }> =
  {
    "--type-title": { text: "Your sandboxes", fontFamily: "var(--display)", fontWeight: 620 },
    "--type-title-compact": { text: "Your sandboxes", fontFamily: "var(--display)", fontWeight: 620 },
    "--type-heading": { text: "Bring your project", fontFamily: "var(--display)", fontWeight: 600 },
    "--type-subhead": { text: "Choose an agent", fontFamily: "var(--display)", fontWeight: 600 },
    "--type-body": { text: "Save an environment.", fontFamily: "var(--body)", fontWeight: 400 },
    "--type-label": { text: "Create sandbox", fontFamily: "var(--body)", fontWeight: 600 },
    "--type-body-sm": { text: "Workspace folder", fontFamily: "var(--body)", fontWeight: 400 },
    "--type-meta": { text: "Workspace path", fontFamily: "var(--body)", fontWeight: 400 },
    "--type-micro": { text: "Hint text", fontFamily: "var(--body)", fontWeight: 400 },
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
            ? 'const sandbox = "web";'
            : name === "--body"
              ? "Save an environment and reuse it."
              : "Your sandboxes";
        return (
          <span
            className="text-subhead leading-[1.35] text-ink [overflow-wrap:anywhere]"
            style={{ fontFamily: `var(${name})` }}
          >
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
          className="leading-[1.16] text-ink [overflow-wrap:anywhere]"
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
        <span className="flex w-full min-w-0 items-center gap-2.5">
          <span className="flex h-5 min-w-0 flex-1 items-center rounded-sm border border-line bg-paper px-0.5">
            <span
              className="block h-3 max-w-full rounded-[3px] bg-brand"
              style={{ width: `var(${name})` }}
            />
          </span>
          <span className="whitespace-nowrap font-mono text-meta text-muted">{value}</span>
        </span>
      );
    case "radii":
      return (
        <span
          className="block h-12 w-[84px] border border-line-strong bg-surface-sunken"
          style={{ borderRadius: `var(${name})` }}
        />
      );
    case "shadows":
      return (
        <span className="flex min-h-16 w-full items-center justify-center rounded-md bg-paper p-3">
          <span
            className="block h-11 w-[88px] rounded-md bg-surface"
            style={{ boxShadow: `var(${name})` }}
          />
        </span>
      );
    case "motion": {
      const style: CSSProperties = isEasingValue(resolved)
        ? { transitionTimingFunction: `var(${name})`, transitionDuration: "450ms" }
        : { transitionDuration: `var(${name})` };
      return (
        <span className="relative block h-7 w-full max-w-[180px] overflow-hidden rounded-full bg-surface-sunken">
          <span
            className="absolute left-1 top-1 size-5 rounded-full bg-brand transition-transform duration-hover ease-out group-hover:translate-x-[140px] motion-reduce:transition-none motion-reduce:group-hover:translate-x-0"
            style={style}
          />
        </span>
      );
    }
    case "focus":
      if (name === "--focus-ring") {
        return (
          <span
            className="inline-flex items-center rounded-md border border-field-border bg-surface px-3.5 py-2 text-label font-semibold text-ink"
            style={{ outline: `var(${name})`, outlineOffset: "var(--focus-ring-offset)" }}
          >
            Focus ring
          </span>
        );
      }
      if (name === "--focus-ring-offset") {
        return (
          <span
            className="inline-flex items-center rounded-md border border-field-border bg-surface px-3.5 py-2 text-label font-semibold text-ink"
            style={{ outline: "var(--focus-ring)", outlineOffset: `var(${name})` }}
          >
            Focus ring
          </span>
        );
      }
      return (
        <span className="font-mono text-meta text-muted [overflow-wrap:anywhere]">{value}</span>
      );
    case "other":
      return (
        <span className="font-mono text-meta text-muted [overflow-wrap:anywhere]">{value}</span>
      );
  }
}

function PaletteView() {
  const colors = readTokens().filter(isColorToken);
  const groups = groupColors(colors);
  return (
    <section className="grid min-w-0 gap-7 p-8 max-[700px]:p-5">
      <p className="m-0 max-w-none text-body-sm leading-[1.6] text-muted">
        Color tokens read from <code>src/styles/theme.css</code> and resolved on <code>:root</code>.
        New tokens appear automatically in their group or under <strong>Other colors</strong>.
      </p>
      {groups.map((group) => (
        <div className="grid min-w-0 gap-3.5" key={group.label}>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <h2 className="m-0 text-[21px] tracking-[-0.4px]">{group.label}</h2>
            <Badge>{group.tokens.length} tokens</Badge>
          </div>
          <div className="grid min-w-0 grid-cols-[repeat(auto-fill,minmax(min(240px,100%),1fr))] gap-4">
            {group.tokens.map((token) => (
              <div
                className="flex min-w-0 flex-col gap-3 rounded-lg border border-line bg-surface p-3.5"
                key={token.name}
              >
                <div className="relative h-14 overflow-hidden rounded-md border border-line-strong bg-[conic-gradient(var(--surface-sunken)_25%,var(--surface)_0_50%,var(--surface-sunken)_0_75%,var(--surface)_0)] [background-size:16px_16px]">
                  <div className="size-full" style={{ backgroundColor: token.value }} />
                </div>
                <div className="grid min-w-0 gap-xs">
                  <code className="text-meta font-semibold text-ink [overflow-wrap:anywhere]">
                    {token.name}
                  </code>
                  <code className="text-meta text-muted [overflow-wrap:anywhere]">
                    {token.resolved}
                  </code>
                </div>
              </div>
            ))}
          </div>
        </div>
      ))}
    </section>
  );
}

function DesignTokensView() {
  const tokens = readTokens().filter((token) => !isColorToken(token));
  const groups = groupTokens(tokens);
  return (
    <section className="grid min-w-0 gap-7 p-8 max-[700px]:p-5">
      <p className="m-0 max-w-none text-body-sm leading-[1.6] text-muted">
        Non-color tokens read from <code>src/styles/theme.css</code>. Each card shows the token
        name, resolved value, and a specimen for its category; new tokens appear automatically.
      </p>
      {groups.map((group) => (
        <div className="grid min-w-0 gap-3.5" key={group.id}>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="grid min-w-0 gap-1">
              <h2 className="m-0 text-[21px] tracking-[-0.4px]">{group.label}</h2>
              <p className="m-0 max-w-none text-body-sm leading-[1.5] text-muted">
                {group.description}
              </p>
            </div>
            <Badge>{group.tokens.length} tokens</Badge>
          </div>
          <div className="grid min-w-0 grid-cols-[repeat(auto-fill,minmax(min(240px,100%),1fr))] gap-4">
            {group.tokens.map((token) => (
              <div
                className={cn(
                  "flex min-w-0 flex-col gap-3 rounded-lg border border-line bg-surface p-3.5",
                  group.id === "motion" && "group",
                )}
                key={token.name}
              >
                <div className="flex min-h-16 min-w-0 flex-1 items-center">
                  {renderTokenSpecimen(group.id, token)}
                </div>
                <div className="grid min-w-0 gap-xs">
                  <code className="text-meta font-semibold text-ink [overflow-wrap:anywhere]">
                    {token.name}
                  </code>
                  <code className="text-meta text-muted [overflow-wrap:anywhere]">
                    {token.resolved}
                  </code>
                </div>
              </div>
            ))}
          </div>
        </div>
      ))}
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
        <div className="[&_.pagehead]:mb-0">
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
      sample: <p>Save an environment with an agent and compatible mixins, then reuse it here.</p>,
    },
    {
      name: "Action label",
      selector: ".btn",
      details: "--type-label 15px · --body · 600 weight",
      sample: <Button variant="primary">Create sandbox</Button>,
    },
    {
      name: "Help text",
      selector: ".help",
      details: "14px / 1.65 · 400 weight · --muted",
      sample: (
        <p className="text-body-sm leading-[1.65] text-muted">
          Choose a project folder or start without one.
        </p>
      ),
    },
    {
      name: "Meta label",
      selector: ".eyebrow",
      details: "--type-meta 13px · 600 weight · --brand-dark",
      sample: <span className="text-meta font-semibold text-brand-dark">Workspace path</span>,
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
    <section className="grid min-w-0 gap-7 p-8 max-[700px]:p-5">
      <p className="m-0 max-w-none text-body-sm leading-[1.6] text-muted">
        Sandy’s typography in context, using element defaults from <code>src/styles/base.css</code>{" "}
        and shared class styles from <code>src/styles/</code> alongside the tokens in{" "}
        <code>src/styles/theme.css</code>.
      </p>
      <div className="grid min-w-0 gap-3.5">
        {specimens.map((specimen) => (
          <div
            className="grid min-w-0 grid-cols-[minmax(180px,220px)_minmax(0,1fr)] items-start gap-5 rounded-lg border border-line bg-surface px-[18px] py-4 max-[700px]:grid-cols-[minmax(0,1fr)] max-[700px]:gap-3"
            key={specimen.name}
          >
            <div className="grid min-w-0 content-start gap-1">
              <strong className="text-label font-semibold text-ink">{specimen.name}</strong>
              <code className="text-meta text-brand-dark [overflow-wrap:anywhere]">
                {specimen.selector}
              </code>
              <span className="text-meta leading-[1.45] text-muted [overflow-wrap:anywhere]">
                {specimen.details}
              </span>
            </div>
            <div className="min-w-0 rounded-md bg-paper p-4 [&>:first-child]:mt-0 [&>:last-child]:mb-0 [&_pre]:m-0">
              {specimen.sample}
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}

export const Palette = {
  parameters: {
    docs: {
      description: {
        story:
          "Every color token from `src/styles/theme.css` grouped into neutrals and surfaces, brand and accent colors, status and feedback colors, with a fallback group for new tokens.",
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
          "Every non-color token from `src/styles/theme.css`, grouped into typography, spacing, radii, shadows, motion, focus, and other tokens, with a live specimen and resolved value for each.",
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
