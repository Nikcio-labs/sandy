// The manager bundler uses the classic JSX runtime, unlike the Vite preview.
import React, { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import {
  addons,
  types,
  useChannel,
  useStorybookApi,
  useStorybookState,
  experimental_getStatusStore,
  experimental_useStatusStore,
  experimental_useTestProviderStore,
} from "storybook/manager-api";
import {
  AddonPanel,
  Badge,
  Button,
  EmptyTabContent,
  TabsView,
  createCopyToClipboardFunction,
} from "storybook/internal/components";
import {
  STORY_CHANGED,
  STORY_FINISHED,
  STORY_HOT_UPDATED,
  STORY_RENDER_PHASE_CHANGED,
} from "storybook/internal/core-events";
import { HIGHLIGHT, REMOVE_HIGHLIGHT, SCROLL_INTO_VIEW } from "storybook/highlight";
import { useTheme } from "storybook/theming/emotion";
import {
  PROPERTY_EVENTS,
  PROPERTY_REPORT_TYPE,
  type PropertyCheckNode,
  type PropertyReport,
} from "../src/test/properties/protocol";
import {
  properties,
  propertyKeys,
  providerId,
  statusId,
  storyProperties,
  type Property,
} from "../src/test/stories/properties";
import { sandyPalette } from "./theme";

const live = (globalThis as { CONFIG_TYPE?: string }).CONFIG_TYPE === "DEVELOPMENT";
const HIGHLIGHT_ID = `${providerId}/highlight`;

type PanelTab = "violations" | "passes" | "not-run";

interface PanelCheckItem {
  id: string;
  title: string;
  rule: string;
  kind: "invariant" | "interactive";
  scope?: "component" | "global";
  status: "violation" | "pass" | "pending" | "not-run";
  checked?: number;
  nodes: PropertyCheckNode[];
  propertyKey?: Property;
  description?: string;
  command?: string;
}

interface ReportStoreState {
  reports: Record<string, PropertyReport>;
  errors: Record<string, string>;
  phase: "initial" | "running" | "ready";
  highlighted: boolean;
}

let storeState: ReportStoreState = {
  reports: {},
  errors: {},
  phase: "initial",
  highlighted: false,
};
const listeners = new Set<() => void>();

function setStoreState(updater: (prev: ReportStoreState) => ReportStoreState) {
  storeState = updater(storeState);
  for (const listener of listeners) listener();
}

function subscribeStore(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function useReportStore() {
  return useSyncExternalStore(subscribeStore, () => storeState, () => storeState);
}

const useRunning = () =>
  experimental_useTestProviderStore((state) => state[providerId] === "test-provider-state:running");

function useStoryCheckGroups(storyId: string) {
  const { reports, errors, phase, highlighted } = useReportStore();
  const statuses = experimental_useStatusStore();
  const report = reports[storyId];
  const error = errors[storyId];
  const interactiveKeys = useMemo(() => storyProperties(storyId), [storyId]);

  const groups = useMemo(() => {
    const violations: PanelCheckItem[] = [];
    const passes: PanelCheckItem[] = [];
    const notRun: PanelCheckItem[] = [];

    if (report) {
      for (const item of report.violations) {
        violations.push({
          id: item.id,
          title: item.title,
          rule: item.rule,
          kind: "invariant",
          scope: item.scope,
          status: "violation",
          checked: item.checked,
          nodes: item.nodes,
        });
      }
      for (const item of report.passes) {
        passes.push({
          id: item.id,
          title: item.title,
          rule: item.rule,
          kind: "invariant",
          scope: item.scope,
          status: "pass",
          checked: item.checked,
          nodes: item.nodes,
        });
      }
    }

    for (const key of interactiveKeys) {
      const def = properties[key];
      const result = statuses[storyId]?.[statusId(key)];
      const command = `pnpm test:properties both ${key}`;
      const base = {
        id: key,
        title: def.title,
        rule: def.rule,
        kind: "interactive" as const,
        nodes: [] as PropertyCheckNode[],
        propertyKey: key,
        description: result?.description,
        command,
      };
      if (result?.value === "status-value:error") {
        violations.push({ ...base, status: "violation" });
      } else if (result?.value === "status-value:success") {
        passes.push({ ...base, status: "pass" });
      } else if (result?.value === "status-value:pending") {
        notRun.push({ ...base, status: "pending" });
      } else {
        notRun.push({ ...base, status: "not-run" });
      }
    }

    return { violations, passes, notRun };
  }, [report, interactiveKeys, statuses, storyId]);

  return {
    ...groups,
    hasInteractive: interactiveKeys.length > 0,
    hasReport: Boolean(report),
    error,
    phase,
    highlighted,
  };
}

function SvgIcon({
  children,
  size = 14,
  style,
}: {
  children: React.ReactNode;
  size?: number;
  style?: React.CSSProperties;
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      style={{ display: "block", flexShrink: 0, ...style }}
    >
      {children}
    </svg>
  );
}

const ChevronIcon = ({ open }: { open: boolean }) => (
  <SvgIcon
    style={{
      transition: "transform 0.1s ease-in-out",
      transform: `rotate(${open ? -180 : 0}deg)`,
    }}
  >
    <path d="M4 6l4 4 4-4" />
  </SvgIcon>
);

const EyeIcon = ({ off }: { off: boolean }) => (
  <SvgIcon>
    <path d="M1.5 8s2.4-4 6.5-4 6.5 4 6.5 4-2.4 4-6.5 4-6.5-4-6.5-4Z" />
    <circle cx="8" cy="8" r="1.75" />
    {off && <path d="M2.5 2.5l11 11" />}
  </SvgIcon>
);

const ExpandCollapseIcon = ({ expanded }: { expanded: boolean }) => (
  <SvgIcon>
    {expanded ? (
      <>
        <path d="M4.5 10.5L8 7l3.5 3.5" />
        <path d="M4.5 5.5L8 9l3.5-3.5" />
      </>
    ) : (
      <>
        <path d="M4.5 6.5L8 3l3.5 3.5" />
        <path d="M4.5 9.5L8 13l3.5-3.5" />
      </>
    )}
  </SvgIcon>
);

const SyncIcon = () => (
  <SvgIcon>
    <path d="M13 8a5 5 0 1 1-1.3-3.4" />
    <path d="M13 2.5v2.6h-2.6" />
  </SvgIcon>
);

const PinIcon = () => (
  <SvgIcon size={12}>
    <circle cx="8" cy="8" r="2.2" />
    <path d="M8 2v2M8 12v2M2 8h2M12 8h2" />
  </SvgIcon>
);

function CopyCommandButton({ command }: { command: string }) {
  const [copied, setCopied] = useState(false);
  const copy = useCallback(async () => {
    const fn = createCopyToClipboardFunction();
    await fn(command);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  }, [command]);
  return (
    <Button ariaLabel={`Copy command ${command}`} size="small" onClick={() => void copy()}>
      {copied ? "Copied" : "Copy command"}
    </Button>
  );
}

function ReportList({
  items,
  emptyTitle,
  expandedIds,
  onToggle,
  onJump,
  onRunProperty,
  running,
}: {
  items: PanelCheckItem[];
  emptyTitle: string;
  expandedIds: Set<string>;
  onToggle: (id: string) => void;
  onJump: (selector: string) => void;
  onRunProperty: (key: Property) => void;
  running: boolean;
}) {
  const theme = useTheme();
  if (!items.length) {
    return <EmptyTabContent title={emptyTitle} />;
  }
  return (
    <div>
      {items.map((item) => {
        const expanded = expandedIds.has(item.id);
        const detailsId = `property-details:${item.id}`;
        const badgeStatus =
          item.status === "violation"
            ? "negative"
            : item.status === "pending"
              ? "warning"
              : item.status === "pass" && item.kind === "interactive"
                ? "positive"
                : "neutral";
        const badgeLabel =
          item.kind === "interactive"
            ? item.status === "violation"
              ? "Failed"
              : item.status === "pending"
                ? "Running"
                : item.status === "pass"
                  ? "Passed"
                  : "Interactive"
            : item.scope === "global"
              ? "Global"
              : item.status === "violation"
                ? "Violation"
                : null;
        const countValue =
          item.kind === "invariant"
            ? item.status === "violation"
              ? item.nodes.length
              : (item.checked ?? 0)
            : null;
        return (
          <div
            key={item.id}
            style={{
              display: "flex",
              flexDirection: "column",
              width: "100%",
              borderBottom: `1px solid ${theme.appBorderColor}`,
              fontSize: theme.typography.size.s2,
            }}
          >
            <div
              onClick={() => onToggle(item.id)}
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                gap: 8,
                padding: "6px 10px 6px 15px",
                minHeight: 40,
                cursor: "pointer",
              }}
            >
              <div
                style={{
                  display: "flex",
                  alignItems: "baseline",
                  flexWrap: "wrap",
                  flexGrow: 1,
                  minWidth: 0,
                  gap: 8,
                }}
              >
                <strong style={{ color: theme.color.defaultText }}>{item.title}</strong>
                <span
                  style={{
                    color: sandyPalette.muted,
                    fontFamily: theme.typography.fonts.mono,
                    fontSize: theme.typography.size.s1,
                  }}
                >
                  {item.id}
                </span>
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: 6, flexShrink: 0 }}>
                {badgeLabel && <Badge status={badgeStatus}>{badgeLabel}</Badge>}
                {item.kind === "interactive" && live && item.propertyKey && (
                  <Button
                    ariaLabel={`Run property ${item.propertyKey}`}
                    size="small"
                    disabled={running}
                    onClick={(event) => {
                      event.stopPropagation();
                      onRunProperty(item.propertyKey!);
                    }}
                  >
                    {item.status === "not-run" ? "Run" : "Rerun"}
                  </Button>
                )}
                {countValue !== null && (
                  <span
                    title={
                      item.status === "violation"
                        ? `${countValue} violating ${countValue === 1 ? "element" : "elements"}`
                        : `${countValue} checked ${countValue === 1 ? "element" : "elements"}`
                    }
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      justifyContent: "center",
                      color: sandyPalette.muted,
                      minWidth: 24,
                      height: 24,
                      fontVariantNumeric: "tabular-nums",
                    }}
                  >
                    {countValue}
                  </span>
                )}
                <Button
                  variant="ghost"
                  padding="small"
                  ariaLabel={`${expanded ? "Collapse" : "Expand"} details for: ${item.title}`}
                  aria-expanded={expanded}
                  aria-controls={detailsId}
                  onClick={(event) => {
                    event.stopPropagation();
                    onToggle(item.id);
                  }}
                >
                  <ChevronIcon open={expanded} />
                </Button>
              </div>
            </div>
            {expanded && (
              <div
                id={detailsId}
                style={{
                  display: "flex",
                  flexDirection: "column",
                  gap: 12,
                  padding: "2px 15px 16px 15px",
                  lineHeight: 1.5,
                }}
              >
                <p style={{ margin: 0, color: theme.color.defaultText }}>{item.rule}</p>

                {item.kind === "invariant" && item.nodes.length > 0 && (
                  <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                    {item.nodes.map((node, index) => (
                      <div
                        key={`${item.id}-node-${index}`}
                        style={{
                          display: "flex",
                          flexDirection: "column",
                          gap: 6,
                          padding: "10px 12px",
                          borderRadius: 6,
                          border: `1px solid ${theme.appBorderColor}`,
                          background: theme.background.app,
                        }}
                      >
                        <div
                          style={{
                            display: "flex",
                            justifyContent: "space-between",
                            alignItems: "center",
                            gap: 8,
                            flexWrap: "wrap",
                          }}
                        >
                          <span
                            style={{
                              color:
                                item.status === "violation"
                                  ? sandyPalette.brandDark
                                  : theme.color.defaultText,
                              fontWeight: item.status === "violation" ? 600 : 400,
                            }}
                          >
                            {index + 1}. {node.message}
                          </span>
                          {node.selector && (
                            <Button
                              size="small"
                              ariaLabel={`Jump to element ${index + 1} for ${item.title}`}
                              onClick={() => onJump(node.selector!)}
                            >
                              <PinIcon /> Jump to element
                            </Button>
                          )}
                        </div>
                        {node.html && (
                          <code
                            style={{
                              display: "block",
                              fontFamily: theme.typography.fonts.mono,
                              fontSize: theme.typography.size.s1,
                              color: sandyPalette.muted,
                              whiteSpace: "pre-wrap",
                              overflowWrap: "anywhere",
                            }}
                          >
                            {node.html}
                          </code>
                        )}
                        {node.selector && (
                          <code
                            style={{
                              display: "block",
                              fontFamily: theme.typography.fonts.mono,
                              fontSize: theme.typography.size.s1,
                              color: theme.color.secondary,
                              overflowWrap: "anywhere",
                            }}
                          >
                            {node.selector}
                          </code>
                        )}
                      </div>
                    ))}
                    {item.status === "pass" &&
                      typeof item.checked === "number" &&
                      item.checked > item.nodes.length && (
                        <span style={{ color: sandyPalette.muted, fontSize: theme.typography.size.s1 }}>
                          Showing {item.nodes.length} of {item.checked} checked elements.
                        </span>
                      )}
                  </div>
                )}

                {item.kind === "invariant" && item.nodes.length === 0 && (
                  <p style={{ margin: 0, color: sandyPalette.muted }}>
                    {item.checked && item.checked > 0
                      ? `Checked ${item.checked} visible ${item.checked === 1 ? "element" : "elements"} on this story.`
                      : "No matching elements in the current story state. Interact with the story and rerun to recheck."}
                  </p>
                )}

                {item.kind === "interactive" && (
                  <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                    {item.description && (
                      <div
                        role="status"
                        style={{
                          padding: "8px 10px",
                          borderRadius: 6,
                          border: `1px solid ${theme.appBorderColor}`,
                          background: theme.background.app,
                          whiteSpace: "pre-wrap",
                          overflowWrap: "anywhere",
                          fontFamily: theme.typography.fonts.mono,
                          fontSize: theme.typography.size.s1,
                          color:
                            item.status === "violation"
                              ? sandyPalette.brandDark
                              : sandyPalette.muted,
                        }}
                      >
                        {item.description}
                      </div>
                    )}
                    {item.command && (
                      <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                        <code
                          style={{
                            fontFamily: theme.typography.fonts.mono,
                            fontSize: theme.typography.size.s1,
                            color: sandyPalette.muted,
                          }}
                        >
                          {item.command}
                        </code>
                        <CopyCommandButton command={item.command} />
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

function PanelTitle() {
  const api = useStorybookApi();
  const { storyId } = useStorybookState();
  const { violations } = useStoryCheckGroups(storyId);
  const selectedPanel = api.getSelectedPanel();
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
      <span>Properties</span>
      {violations.length > 0 && (
        <Badge compact status={selectedPanel === providerId ? "active" : "neutral"}>
          {violations.length}
        </Badge>
      )}
    </div>
  );
}

function Properties() {
  const api = useStorybookApi();
  const theme = useTheme();
  const { storyId } = useStorybookState();
  const running = useRunning();
  const { violations, passes, notRun, hasInteractive, hasReport, error, highlighted } =
    useStoryCheckGroups(storyId);

  const [manualTab, setManualTab] = useState<{ storyId: string; tab: PanelTab } | null>(null);
  const [expandedByStory, setExpandedByStory] = useState<Record<string, string[]>>({});
  const emit = useChannel({});

  const defaultTab: PanelTab = violations.length > 0 ? "violations" : "passes";
  const activeTab: PanelTab =
    manualTab?.storyId === storyId &&
    (manualTab.tab !== "not-run" || hasInteractive)
      ? manualTab.tab
      : defaultTab;

  const activeItems =
    activeTab === "violations" ? violations : activeTab === "passes" ? passes : notRun;

  const expandedIds = useMemo(
    () => new Set(expandedByStory[storyId] ?? []),
    [expandedByStory, storyId],
  );

  // If the panel opens after the initial story render already finished before listeners attached, request a scan once.
  useEffect(() => {
    if (!storyId || storyId.startsWith("foundations--") || hasReport || error) return;
    emit(PROPERTY_EVENTS.RERUN, storyId);
  }, [storyId, hasReport, error, emit]);

  // Keep canvas highlights synchronized with the active tab, matching @storybook/addon-a11y.
  useEffect(() => {
    emit(REMOVE_HIGHLIGHT, HIGHLIGHT_ID);
    if (!highlighted) return;
    const selectors = [
      ...new Set(
        activeItems.flatMap((item) =>
          item.nodes.map((node) => node.selector).filter((selector): selector is string => Boolean(selector)),
        ),
      ),
    ];
    if (!selectors.length) return;
    const color =
      activeTab === "violations" ? theme.color.negative : theme.color.positive;
    emit(HIGHLIGHT, {
      id: HIGHLIGHT_ID,
      selectors,
      styles: {
        outline: `1px solid color-mix(in srgb, ${color}, transparent 25%)`,
        backgroundColor: `color-mix(in srgb, ${color}, transparent 82%)`,
      },
      hoverStyles: { outlineWidth: "2px" },
    });
    return () => {
      emit(REMOVE_HIGHLIGHT, HIGHLIGHT_ID);
    };
  }, [emit, highlighted, activeItems, activeTab, theme.color.negative, theme.color.positive]);

  const toggleItem = useCallback(
    (id: string) => {
      setExpandedByStory((prev) => {
        const current = new Set(prev[storyId] ?? []);
        if (current.has(id)) current.delete(id);
        else current.add(id);
        return { ...prev, [storyId]: [...current] };
      });
    },
    [storyId],
  );

  const allExpanded =
    activeItems.length > 0 && activeItems.every((item) => expandedIds.has(item.id));

  const toggleAll = useCallback(() => {
    setExpandedByStory((prev) => {
      const current = new Set(prev[storyId] ?? []);
      if (allExpanded) {
        for (const item of activeItems) current.delete(item.id);
      } else {
        for (const item of activeItems) current.add(item.id);
      }
      return { ...prev, [storyId]: [...current] };
    });
  }, [allExpanded, activeItems, storyId]);

  const toggleHighlight = useCallback(() => {
    setStoreState((prev) => ({ ...prev, highlighted: !prev.highlighted }));
  }, []);

  const handleRerun = useCallback(() => {
    if (!storyId || storyId.startsWith("foundations--")) return;
    setStoreState((prev) => ({ ...prev, phase: "running" }));
    emit(PROPERTY_EVENTS.RERUN, storyId);
  }, [emit, storyId]);

  const handleJump = useCallback(
    (selector: string) => {
      emit(SCROLL_INTO_VIEW, selector);
    },
    [emit],
  );

  const handleRunProperty = useCallback(
    (key: Property) => {
      api.emit(providerId, key);
    },
    [api],
  );

  const hasSelectors = activeItems.some((item) => item.nodes.some((node) => node.selector));

  const tabs = useMemo(() => {
    const tabLabel = (label: string, id: PanelTab, count: number) => (
      <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
        <span>{label}</span>
        <Badge compact status={activeTab === id ? "active" : "neutral"}>
          {count}
        </Badge>
      </div>
    );
    const list = [
      {
        id: "violations",
        title: tabLabel("Violations", "violations", violations.length),
        children: (
          <ReportList
            items={violations}
            emptyTitle="No property violations found."
            expandedIds={expandedIds}
            onToggle={toggleItem}
            onJump={handleJump}
            onRunProperty={handleRunProperty}
            running={running}
          />
        ),
      },
      {
        id: "passes",
        title: tabLabel("Passes", "passes", passes.length),
        children: (
          <ReportList
            items={passes}
            emptyTitle="No passing property checks found."
            expandedIds={expandedIds}
            onToggle={toggleItem}
            onJump={handleJump}
            onRunProperty={handleRunProperty}
            running={running}
          />
        ),
      },
    ];
    if (hasInteractive) {
      list.push({
        id: "not-run",
        title: tabLabel("Not run", "not-run", notRun.length),
        children: (
          <ReportList
            items={notRun}
            emptyTitle="All interactive checks for this story have run."
            expandedIds={expandedIds}
            onToggle={toggleItem}
            onJump={handleJump}
            onRunProperty={handleRunProperty}
            running={running}
          />
        ),
      });
    }
    return list;
  }, [
    activeTab,
    violations,
    passes,
    notRun,
    hasInteractive,
    expandedIds,
    toggleItem,
    handleJump,
    handleRunProperty,
    running,
  ]);

  if (error) {
    return (
      <div
        role="region"
        aria-label="Story properties"
        style={{
          height: "100%",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          gap: 12,
          padding: 20,
          textAlign: "center",
          fontSize: theme.typography.size.s2,
        }}
      >
        <strong>Property checks encountered an error</strong>
        <p style={{ margin: 0, color: sandyPalette.muted, maxWidth: 520 }}>{error}</p>
        <Button ariaLabel="Rerun property checks" onClick={handleRerun}>
          Rerun property checks
        </Button>
      </div>
    );
  }

  if (!hasReport) {
    return (
      <div
        role="region"
        aria-label="Story properties"
        style={{
          height: "100%",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          gap: 8,
          padding: 20,
          fontSize: theme.typography.size.s2,
        }}
      >
        <strong>Running property checks</strong>
        <p style={{ margin: 0, color: sandyPalette.muted }}>
          Checking the rendered story…
        </p>
      </div>
    );
  }

  return (
    <div
      role="region"
      aria-label="Story properties"
      style={{
        width: "100%",
        height: "100%",
        position: "relative",
        overflow: "hidden",
        display: "flex",
        flexDirection: "column",
      }}
    >
      <TabsView
        backgroundColor={theme.background.app}
        panelProps={{ hasScrollbar: true }}
        tabs={tabs}
        selected={activeTab}
        onSelectionChange={(key) => setManualTab({ storyId, tab: key as PanelTab })}
        tools={
          <div style={{ display: "flex", justifyContent: "flex-end", gap: 6 }}>
            <Button
              variant="ghost"
              padding="small"
              disabled={!hasSelectors}
              onClick={toggleHighlight}
              ariaLabel={
                highlighted
                  ? "Hide property check element highlights"
                  : "Highlight elements checked by properties"
              }
            >
              <EyeIcon off={highlighted} />
            </Button>
            <Button
              variant="ghost"
              padding="small"
              disabled={activeItems.length === 0}
              onClick={toggleAll}
              ariaLabel={allExpanded ? "Collapse all property checks" : "Expand all property checks"}
              aria-expanded={allExpanded}
            >
              <ExpandCollapseIcon expanded={allExpanded} />
            </Button>
            <Button
              variant="ghost"
              padding="small"
              onClick={handleRerun}
              ariaLabel="Rerun property checks"
            >
              <SyncIcon />
            </Button>
          </div>
        }
      />
    </div>
  );
}

function Summary(): React.ReactElement {
  const statuses = experimental_useStatusStore();
  const results = propertyKeys.map(
    (key) => statuses[properties[key].story]?.[statusId(key)]?.value,
  );
  const passed = results.filter((value) => value === "status-value:success").length;
  const failed = results.filter((value) => value === "status-value:error").length;
  const running = useRunning();
  return (
    <div style={{ padding: "8px 12px", fontSize: 12 }} role="status">
      <strong>UI properties</strong> · {running ? "Running · " : ""}
      {passed}/{propertyKeys.length} passed{failed ? ` · ${failed} failed` : ""}
    </div>
  );
}

addons.register(providerId, (api) => {
  const channel = api.getChannel();
  if (channel) {
    channel.on(PROPERTY_EVENTS.RESULT, (report: PropertyReport, id?: string) => {
      const targetId = id ?? report.storyId;
      setStoreState((prev) => {
        const nextErrors = { ...prev.errors };
        delete nextErrors[targetId];
        return {
          ...prev,
          reports: { ...prev.reports, [targetId]: report },
          errors: nextErrors,
          phase: "ready",
        };
      });
    });
    channel.on(PROPERTY_EVENTS.ERROR, (message: string, id?: string) => {
      const targetId = id ?? api.getCurrentStoryData()?.id;
      if (!targetId) return;
      setStoreState((prev) => ({
        ...prev,
        errors: { ...prev.errors, [targetId]: message },
        phase: "ready",
      }));
    });
    channel.on(
      STORY_FINISHED,
      ({
        storyId,
        reporters,
      }: {
        storyId?: string;
        reporters?: { type: string; result?: PropertyReport }[];
      }) => {
        const report = reporters?.find((entry) => entry.type === PROPERTY_REPORT_TYPE)?.result;
        if (!report) return;
        const targetId = storyId ?? report.storyId;
        setStoreState((prev) => {
          const nextErrors = { ...prev.errors };
          delete nextErrors[targetId];
          return {
            ...prev,
            reports: { ...prev.reports, [targetId]: report },
            errors: nextErrors,
            phase: "ready",
          };
        });
      },
    );
    channel.on(STORY_RENDER_PHASE_CHANGED, ({ newPhase, storyId }: { newPhase?: string; storyId?: string }) => {
      if (newPhase === "afterEach") {
        setStoreState((prev) => ({ ...prev, phase: "running" }));
      } else if (newPhase === "loading") {
        setStoreState((prev) => {
          const nextErrors = storyId && storyId in prev.errors ? { ...prev.errors } : prev.errors;
          if (storyId && nextErrors !== prev.errors) delete nextErrors[storyId];
          return { ...prev, errors: nextErrors, phase: "initial" };
        });
      }
    });
    channel.on(STORY_CHANGED, () => {
      channel.emit(REMOVE_HIGHLIGHT, HIGHLIGHT_ID);
    });
    channel.on(STORY_HOT_UPDATED, () => {
      const current = api.getCurrentStoryData()?.id;
      if (current && !current.startsWith("foundations--")) {
        setStoreState((prev) => ({ ...prev, phase: "running" }));
        channel.emit(PROPERTY_EVENTS.RERUN, current);
      }
    });
  }

  addons.add(providerId, {
    type: types.PANEL,
    title: PanelTitle,
    match: ({ viewMode, storyId }) => viewMode === "story" && !storyId?.startsWith("foundations--"),
    render: ({ active }) => (
      <AddonPanel active={!!active} hasScrollbar={false}>
        <Properties />
      </AddonPanel>
    ),
  });
  if (!live) return;
  const stores = propertyKeys.map((key) => experimental_getStatusStore(statusId(key)));
  for (const store of stores)
    store.onSelect(() => {
      api.setSelectedPanel(providerId);
      api.togglePanel(true);
    });
  addons.add(`${providerId}/tests`, {
    type: types.experimental_TEST_PROVIDER,
    render: Summary,
    clear: () => stores.forEach((store) => store.unset()),
  });
});
