import type { UsageEntry } from "virtual:sandy-usage";
import "./usage.css";

export type UsageKind = "token" | "component" | "icon" | "class";
export type UsageFilter = "all" | "unused" | "single";

function plural(count: number, singular: string, pluralWord = `${singular}s`): string {
  return count === 1 ? singular : pluralWord;
}

function summarizeAreas(files: UsageEntry[]): {
  features: string[];
  hasNonFeature: boolean;
} {
  const features = new Set<string>();
  let hasNonFeature = false;
  for (const entry of files) {
    if (entry.area.startsWith("feature:")) {
      features.add(entry.areaLabel);
    } else if (entry.area === "app" || entry.area === "common") {
      hasNonFeature = true;
    }
  }
  return { features: [...features].sort(), hasNonFeature };
}

function badgeMeta({
  kind,
  files,
  aliases = [],
  variant,
}: {
  kind: UsageKind;
  files: UsageEntry[];
  aliases?: string[];
  variant: "compact" | "panel";
}): { text: string; tone: "neutral" | "accent" | "danger" } {
  const count = files.length;

  switch (kind) {
    case "token":
      if (count === 0 && aliases.length === 0) {
        return { text: "Unused", tone: "danger" };
      }
      if (count === 0) {
        return { text: "Alias only", tone: "accent" };
      }
      if (count === 1) {
        return { text: "1 file", tone: "accent" };
      }
      return { text: `${count} files`, tone: "neutral" };

    case "component": {
      if (count === 0) {
        return { text: "Unused", tone: "danger" };
      }
      const { features, hasNonFeature } = summarizeAreas(files);
      if (features.length === 1 && !hasNonFeature) {
        const text =
          variant === "panel"
            ? `1 feature (${features[0]}) · ${count} ${plural(count, "file")}`
            : `1 feature · ${count}`;
        return { text, tone: "accent" };
      }
      if (count === 1) {
        return { text: "1 file", tone: "accent" };
      }
      if (features.length > 1) {
        return {
          text: `${features.length} features · ${count} files`,
          tone: "neutral",
        };
      }
      return { text: `${count} files`, tone: "neutral" };
    }

    case "icon":
      if (count === 0) {
        return { text: "Unused", tone: "danger" };
      }
      if (count === 1) {
        return { text: "1 file", tone: "accent" };
      }
      return { text: `${count} files`, tone: "neutral" };

    case "class":
      if (count === 0) {
        return { text: "0 static matches", tone: "danger" };
      }
      if (count === 1) {
        return { text: "1 file", tone: "accent" };
      }
      return { text: `${count} files`, tone: "neutral" };
  }
}

function groupByArea(files: UsageEntry[]): Array<{ area: string; label: string; entries: UsageEntry[] }> {
  const groups = new Map<string, { area: string; label: string; entries: UsageEntry[] }>();
  for (const entry of files) {
    const existing = groups.get(entry.area);
    if (existing) {
      existing.entries.push(entry);
    } else {
      groups.set(entry.area, {
        area: entry.area,
        label: entry.areaLabel,
        entries: [entry],
      });
    }
  }
  return [...groups.values()].sort((a, b) => a.label.localeCompare(b.label));
}

function displayPath(file: string): string {
  return file.startsWith("src/") ? file.slice(4) : file;
}

export function UsageDisclosure({
  files,
  aliases = [],
  kind,
  label,
  variant = "compact",
}: {
  files: UsageEntry[];
  aliases?: string[];
  kind: UsageKind;
  label?: string;
  variant?: "compact" | "panel";
}) {
  const badge = badgeMeta({ kind, files, aliases, variant });
  const badgeClass =
    badge.tone === "danger"
      ? "badge danger"
      : badge.tone === "accent"
        ? "badge accent"
        : "badge";
  const areaGroups = groupByArea(files);

  return (
    <details
      className={variant === "panel" ? "usage-panel" : "usage-disclosure"}
      data-usage-kind={kind}
    >
      <summary className="usage-summary">
        {variant === "panel" ? (
          <span className="usage-panel-heading">Used in the app</span>
        ) : null}
        {label ? <code className="usage-label">{label}</code> : null}
        <span className={badgeClass}>{badge.text}</span>
      </summary>
      <div className="usage-body">
        {aliases.length > 0 ? (
          <p className="usage-aliases">
            Aliased by:{" "}
            {aliases.map((alias, index) => (
              <span key={alias}>
                {index > 0 ? ", " : null}
                <code>{alias}</code>
              </span>
            ))}
          </p>
        ) : null}

        {files.length === 0 ? (
          <p className="usage-empty">
            No references outside tests and stories.
          </p>
        ) : (
          <ul className="usage-file-list">
            {areaGroups.map((group) => (
              <li className="usage-area-group" key={group.area}>
                <span className="usage-area">{group.label}</span>
                <ul className="usage-area-files">
                  {group.entries.map((entry) => (
                    <li key={entry.file}>
                      <code>{displayPath(entry.file)}</code>
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ul>
        )}

        {kind === "class" ? (
          <p className="usage-note">
            Static JSX heuristic; dynamic class strings may add callers.
          </p>
        ) : null}
      </div>
    </details>
  );
}

export function UsageFilterBar({
  filter,
  onChange,
  total,
  unused,
  single,
}: {
  filter: UsageFilter;
  onChange: (next: UsageFilter) => void;
  total: number;
  unused: number;
  single: number;
}) {
  const options: Array<{ id: UsageFilter; label: string; count: number }> = [
    { id: "all", label: "All", count: total },
    { id: "unused", label: "Unused", count: unused },
    { id: "single", label: "Single file", count: single },
  ];

  return (
    <div className="usage-filter-bar" role="group" aria-label="Filter by app usage">
      <span className="usage-filter-label">App usage</span>
      <div className="usage-filter-buttons">
        {options.map((option) => (
          <button
            key={option.id}
            type="button"
            className="usage-filter-btn"
            aria-pressed={filter === option.id}
            onClick={() => onChange(option.id)}
          >
            <span>{option.label}</span>
            <span className="usage-filter-count">{option.count}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
