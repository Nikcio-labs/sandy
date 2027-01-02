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
import { cn } from "../../../common/lib/cn";
import { OpenButton, type Method } from "../../connect";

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
      className="@container"
      aria-label="Local sandboxes"
      aria-busy={refreshing || (loading && installed && !blocked)}
      onFocus={(event) => {
        const row = (event.target as HTMLElement).closest<HTMLElement>(".row[data-sandbox]");
        focusedRow.current = row?.dataset.sandbox ?? null;
      }}
    >
      <PanelHeader className="gap-2 p-3 @max-[490px]:[&_.iconbtn]:ml-auto">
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
          className="min-w-[135px] max-w-[330px] flex-1 [&_input]:w-full @max-[490px]:order-3 @max-[490px]:max-w-none @max-[490px]:basis-full"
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
          <span
            className={cn(
              "avatar mx-auto mb-4 grid size-[46px] shrink-0 place-items-center rounded-lg",
              filtered ? "sand bg-sand-soft text-sand" : "bg-brand-soft text-brand-dark",
            )}
          >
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
              className={cn(
                "row flex items-center gap-5 pr-5 transition-colors duration-hover ease-hover [&+.row]:border-t [&+.row]:border-line max-[1199px]:gap-2.5 max-[1199px]:pr-3",
                selected === sandbox.name
                  ? "selected bg-brand-faint shadow-[inset_3px_0_var(--brand)]"
                  : "hover:bg-surface-soft",
              )}
              data-sandbox={sandbox.name}
              aria-busy={busy}
            >
              <button
                className="rowselect flex min-w-0 flex-1 items-center gap-[14px] border-0 bg-transparent py-5 pl-5 pr-0 text-left outline-offset-[-3px] enabled:active:transform-none max-[1199px]:gap-2.5 max-[1199px]:pl-3 max-[580px]:grid max-[580px]:grid-cols-1 max-[580px]:justify-items-start max-[580px]:gap-2 max-[580px]:py-[14px] max-[580px]:[&_.avatar]:hidden"
                aria-pressed={selected === sandbox.name}
                title={sandbox.name}
                onClick={() => onSelect(selected === sandbox.name ? null : sandbox.name)}
              >
                <Avatar name={sandbox.name} />
                <span className="rowinfo min-w-0 flex-1 max-[580px]:max-w-full">
                  <span className="rowname block truncate font-display text-[18px] font-semibold tracking-[-0.3px]">
                    {sandbox.name}
                  </span>
                  <span className="rowmeta mt-1 flex items-baseline gap-2 text-body-sm text-muted max-[1199px]:block">
                    {sandbox.agent && (
                      <span className="agent block max-w-[45%] shrink-0 truncate max-[1199px]:max-w-none">
                        {sandbox.agent}
                      </span>
                    )}
                    <span
                      className={cn(
                        "workspace block truncate",
                        sandbox.agent &&
                          "before:mr-2 before:content-['·'] max-[1199px]:before:content-none",
                      )}
                    >
                      {sandbox.workspaces.join(", ") || "No host workspace"}
                    </span>
                  </span>
                </span>
                <StatePill state={sandbox.state} className="max-w-[34%] max-[580px]:max-w-full" />
              </button>
              <span className="rowaction [&_.btn:not(.open-options)]:min-w-[84px] max-[580px]:[&_.btn:not(.open-options)]:min-w-[60px] max-[580px]:[&_.btn:only-child_svg]:hidden">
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
