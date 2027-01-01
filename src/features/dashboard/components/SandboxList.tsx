import { useLayoutEffect, useRef } from "react";
import { SegmentedControl } from "../../../common/components/SegmentedControl";
import { EmptyState } from "../../../common/components/EmptyState";
import { Panel, PanelFooter, PanelHeader } from "../../../common/components/Panel";
import { Button } from "../../../common/components/Button";
import { SkeletonRow } from "../../../common/components/Progress";
import type { SandboxInfo } from "../../../domain/sandbox";
import Icon from "../../../common/components/Icon";
import { Avatar } from "../../../common/components/Avatar";
import { StatePill } from "../../../common/components/StatePill";
import { SearchField } from "../../../common/components/SearchField";
import { stateKind } from "../../../common/lib/sandboxState";
import type { PendingAction } from "../sandboxActions";
import { OpenButton, type Method } from "../../connect";
import "./SandboxList.css";

export function SandboxList({
  sandboxes,
  visible,
  blocked,
  refreshing,
  installed,
  selected,
  pending,
  search,
  onSearch,
  filter,
  onFilter,
  onRefresh,
  onSelect,
  onOpen,
  method = "terminal",
  onCreate,
}: {
  sandboxes: SandboxInfo[] | null;
  visible: SandboxInfo[];
  /** Another app-level error owns the empty list right now. */
  blocked?: boolean;
  refreshing: boolean;
  installed: boolean;
  selected: string | null;
  pending: Map<string, PendingAction>;
  search: string;
  onSearch: (value: string) => void;
  filter: "all" | ReturnType<typeof stateKind>;
  onFilter: (value: "all" | ReturnType<typeof stateKind>) => void;
  onRefresh: () => void;
  /** Passing null deselects and closes the inspector. */
  onSelect: (name: string | null) => void;
  onOpen: (sandbox: SandboxInfo, method?: Method) => void;
  method?: Method;
  onCreate: () => void;
}) {
  const loading = sandboxes === null;
  const counts = { all: sandboxes?.length ?? 0, running: 0, stopped: 0, inactive: 0 };
  for (const sandbox of sandboxes ?? []) counts[stateKind(sandbox.state)]++;
  const filtered = !!search || filter !== "all";
  const section = useRef<HTMLElement>(null);
  const focusedRow = useRef<string | null>(null);
  const previousRows = useRef<string[]>([]);
  const refreshDisabled = refreshing || loading || !installed || blocked;
  useLayoutEffect(() => {
    const names = visible.map((sandbox) => sandbox.name);
    const focused = focusedRow.current;
    if (focused && !names.includes(focused)) {
      const active = document.activeElement;
      if (!active || active === document.body) {
        const previous = previousRows.current;
        const index = previous.indexOf(focused);
        let nextName: string | null = null;
        for (let cursor = index + 1; cursor < previous.length; cursor += 1) {
          if (names.includes(previous[cursor])) {
            nextName = previous[cursor];
            break;
          }
        }
        if (!nextName) {
          for (let cursor = index - 1; cursor >= 0; cursor -= 1) {
            if (names.includes(previous[cursor])) {
              nextName = previous[cursor];
              break;
            }
          }
        }
        const container = section.current;
        if (container && !container.closest("[hidden]")) {
          const target = nextName
            ? container.querySelector<HTMLButtonElement>(
                `.row[data-sandbox="${CSS.escape(nextName)}"] .rowselect`,
              )
            : container.querySelector<HTMLInputElement>("input");
          target?.focus();
        }
      }
      focusedRow.current = null;
    }
    previousRows.current = names;
  }, [visible]);
  return (
    <Panel
      as="section"
      ref={section}
      aria-label="Local sandboxes"
      aria-busy={refreshing || (loading && installed && !blocked)}
      onFocus={(event) => {
        const row = (event.target as HTMLElement).closest<HTMLElement>(".row[data-sandbox]");
        focusedRow.current = row?.dataset.sandbox ?? null;
      }}
    >
      <PanelHeader>
        <SegmentedControl
          label="Filter by state"
          variant="filter"
          value={filter}
          options={(["all", "running", "stopped", "inactive"] as const)
            .filter((kind) => kind !== "inactive" || counts.inactive || filter === kind)
            .map((kind) => ({
              value: kind,
              label: <>{kind[0].toUpperCase() + kind.slice(1)}{!loading && <span>{counts[kind]}</span>}</>,
            }))}
          onChange={onFilter}
        />
        <SearchField
          value={search}
          onChange={onSearch}
          placeholder="Search sandboxes…"
          label="Search sandboxes"
        />
        <Button
          variant="icon"
          aria-label="Refresh sandboxes"
          title="Refresh sandboxes"
          aria-disabled={refreshDisabled || undefined}
          onClick={() => {
            if (refreshDisabled) return;
            onRefresh();
          }}
        >
          <Icon name="refresh" size={16} />
        </Button>
      </PanelHeader>
      {loading && installed && !blocked && (
        <div role="status">
          {Array.from({ length: 3 }, (_, index) => (
            <SkeletonRow key={index} />
          ))}
        </div>
      )}
      {!loading && visible.length === 0 && !blocked && (
        <EmptyState>
          <span className={`avatar ${filtered ? "sand" : ""}`}>
            <Icon name={filtered ? "search" : "dune"} size={22} />
          </span>
          <h3>{filtered ? "No matching sandboxes" : "Room for your next project"}</h3>
          <p>
            {filtered
              ? "Try another state, name, agent, or workspace."
              : "Choose an agent and a project folder, or start without a host folder."}
          </p>
          {filtered ? (
            <Button
              onClick={() => {
                onSearch("");
                onFilter("all");
              }}
            >
              {filter === "all" ? "Clear search" : "Clear filters"}
            </Button>
          ) : (
            <Button variant="primary" onClick={onCreate}>
              Create sandbox
            </Button>
          )}
        </EmptyState>
      )}
      <div className="rows">
        {visible.map((sandbox) => {
          const running = stateKind(sandbox.state) === "running";
          const pendingAction = pending.get(sandbox.name);
          const busy = !!pendingAction;
          // Only a start launched from this row spins here; actions started elsewhere keep the label and just disable the button.
          const starting = pendingAction?.action === "start" && pendingAction.source === "list";
          return (
            <div
              key={sandbox.name}
              className={`row ${selected === sandbox.name ? "selected" : ""}`}
              data-sandbox={sandbox.name}
              aria-busy={busy}
            >
              <button
                className="rowselect"
                aria-pressed={selected === sandbox.name}
                title={sandbox.name}
                onClick={() => onSelect(selected === sandbox.name ? null : sandbox.name)}
              >
                <Avatar name={sandbox.name} />
                <span className="rowinfo">
                  <span className="rowname">{sandbox.name}</span>
                  <span className="rowmeta">
                    {sandbox.agent && <span className="agent">{sandbox.agent}</span>}
                    <span className="workspace">
                      {sandbox.workspaces.join(", ") || "No host workspace"}
                    </span>
                  </span>
                </span>
                <StatePill state={sandbox.state} />
              </button>
              <span className="rowaction">
                <OpenButton
                  compact
                  name={sandbox.name}
                  method={running ? method : null}
                  disabled={busy || !installed}
                  starting={starting}
                  onStart={() => onOpen(sandbox)}
                  onOpen={(next) => onOpen(sandbox, next)}
                />
              </span>
            </div>
          );
        })}
      </div>
      {filtered && sandboxes !== null && (
        <PanelFooter>
          Showing {visible.length} of {sandboxes.length} sandboxes
        </PanelFooter>
      )}
    </Panel>
  );
}
